import { run, all, get } from './database';
import { Contact, IdentifyRequest, ConsolidatedContact } from './types';

// ────────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────────

function now(): string {
    return new Date().toISOString();
}

// ────────────────────────────────────────────────────────────────────────────────
// DB helpers
// ────────────────────────────────────────────────────────────────────────────────

/** Find all (non-deleted) contacts matching email OR phone */
function findMatchingContacts(email: string | null, phoneNumber: string | null): Contact[] {
    if (!email && !phoneNumber) return [];

    if (email && phoneNumber) {
        return all<Contact>(
            `SELECT * FROM Contact
       WHERE deletedAt IS NULL
         AND (email = ? OR phoneNumber = ?)
       ORDER BY createdAt ASC`,
            [email, phoneNumber]
        );
    } else if (email) {
        return all<Contact>(
            `SELECT * FROM Contact WHERE deletedAt IS NULL AND email = ? ORDER BY createdAt ASC`,
            [email]
        );
    } else {
        return all<Contact>(
            `SELECT * FROM Contact WHERE deletedAt IS NULL AND phoneNumber = ? ORDER BY createdAt ASC`,
            [phoneNumber as string]
        );
    }
}

/** Get a contact by id */
function getContactById(id: number): Contact | undefined {
    return get<Contact>('SELECT * FROM Contact WHERE id = ? AND deletedAt IS NULL', [id]);
}

/** Given a contact, resolve it to its ultimate root primary contact */
function getUltimatePrimary(contact: Contact): Contact {
    if (contact.linkPrecedence === 'primary') return contact;
    const primary = getContactById(contact.linkedId as number);
    if (!primary) return contact; // orphaned secondary — treat as primary
    return getUltimatePrimary(primary);
}

/** Get entire cluster (primary + all secondaries) ordered by createdAt ASC */
function getCluster(primaryId: number): Contact[] {
    return all<Contact>(
        `SELECT * FROM Contact
     WHERE deletedAt IS NULL
       AND (id = ? OR linkedId = ?)
     ORDER BY createdAt ASC`,
        [primaryId, primaryId]
    );
}

/**
 * Create a new Contact row.
 * Returns the newly created Contact by refetching via the returned INSERT id.
 */
function createContact(
    email: string | null,
    phoneNumber: string | null,
    linkedId: number | null,
    linkPrecedence: 'primary' | 'secondary'
): Contact {
    const ts = now();
    const newId = run(
        `INSERT INTO Contact (phoneNumber, email, linkedId, linkPrecedence, createdAt, updatedAt, deletedAt)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
        [phoneNumber, email, linkedId, linkPrecedence, ts, ts]
    );

    const created = getContactById(newId);
    if (!created) {
        throw new Error(`Failed to retrieve newly created contact with id=${newId}`);
    }
    return created;
}

/** Demote a primary contact to secondary, pointing it at newPrimaryId */
function demoteToSecondary(contactId: number, newPrimaryId: number): void {
    run(
        `UPDATE Contact
     SET linkedId = ?, linkPrecedence = 'secondary', updatedAt = ?
     WHERE id = ?`,
        [newPrimaryId, now(), contactId]
    );
}

/**
 * Re-parent all secondaries that had oldPrimaryId as their linkedId,
 * pointing them to newPrimaryId instead.
 */
function relinkSecondaries(oldPrimaryId: number, newPrimaryId: number): void {
    run(
        `UPDATE Contact
     SET linkedId = ?, updatedAt = ?
     WHERE linkedId = ? AND deletedAt IS NULL`,
        [newPrimaryId, now(), oldPrimaryId]
    );
}

// ────────────────────────────────────────────────────────────────────────────────
// Build consolidated response
// ────────────────────────────────────────────────────────────────────────────────

function buildConsolidated(primaryId: number): ConsolidatedContact {
    const cluster = getCluster(primaryId);
    const primary = cluster.find((c) => Number(c.id) === primaryId);

    if (!primary) {
        throw new Error(`Primary contact id=${primaryId} not found in cluster`);
    }

    const emails: string[] = [];
    const phones: string[] = [];
    const secondaryIds: number[] = [];

    // Primary's values go first
    if (primary.email) emails.push(primary.email);
    if (primary.phoneNumber) phones.push(primary.phoneNumber);

    // Secondaries (deduplicated)
    for (const c of cluster) {
        if (Number(c.id) === primaryId) continue;
        secondaryIds.push(Number(c.id));
        if (c.email && !emails.includes(c.email)) emails.push(c.email);
        if (c.phoneNumber && !phones.includes(c.phoneNumber)) phones.push(c.phoneNumber);
    }

    return {
        primaryContatctId: primaryId,
        emails,
        phoneNumbers: phones,
        secondaryContactIds: secondaryIds,
    };
}

// ────────────────────────────────────────────────────────────────────────────────
// Main identify function
// ────────────────────────────────────────────────────────────────────────────────

export function identify(req: IdentifyRequest): ConsolidatedContact {
    const email: string | null = req.email ?? null;
    const phoneNumber: string | null =
        req.phoneNumber != null ? String(req.phoneNumber) : null;

    // ── 1. Validate ────────────────────────────────────────────────────────────
    if (!email && !phoneNumber) {
        throw new Error('At least one of email or phoneNumber must be provided');
    }

    // ── 2. Find all directly-matching contacts ─────────────────────────────────
    const matchingContacts = findMatchingContacts(email, phoneNumber);

    // ── 3. No existing contacts → brand-new primary ───────────────────────────
    if (matchingContacts.length === 0) {
        const newContact = createContact(email, phoneNumber, null, 'primary');
        return buildConsolidated(Number(newContact.id));
    }

    // ── 4. Resolve all matched contacts to their root primaries ───────────────
    const primaryMap = new Map<number, Contact>();

    for (const c of matchingContacts) {
        const primary = getUltimatePrimary(c);
        primaryMap.set(Number(primary.id), primary);
    }

    // Sort primaries by createdAt ascending — oldest wins
    const primaries = Array.from(primaryMap.values()).sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const winnerPrimary = primaries[0];
    const winnerId = Number(winnerPrimary.id);

    // ── 5. Merge any extra primaries into the winner ───────────────────────────
    for (let i = 1; i < primaries.length; i++) {
        const loser = primaries[i];
        const loserId = Number(loser.id);
        // Re-parent loser's secondaries to the winner FIRST
        relinkSecondaries(loserId, winnerId);
        // Then demote the loser itself
        demoteToSecondary(loserId, winnerId);
    }

    // ── 6. Check if incoming data adds new information ────────────────────────
    const cluster = getCluster(winnerId);
    const clusterEmails = new Set(cluster.map((c) => c.email).filter(Boolean));
    const clusterPhones = new Set(cluster.map((c) => c.phoneNumber).filter(Boolean));

    const hasNewEmail = email !== null && !clusterEmails.has(email);
    const hasNewPhone = phoneNumber !== null && !clusterPhones.has(phoneNumber);

    if (hasNewEmail || hasNewPhone) {
        createContact(email, phoneNumber, winnerId, 'secondary');
    }

    // ── 7. Return consolidated response ───────────────────────────────────────
    return buildConsolidated(winnerId);
}
