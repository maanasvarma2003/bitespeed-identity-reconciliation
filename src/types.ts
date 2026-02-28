export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export interface Contact extends SqlRow {
    id: number;
    phoneNumber: string | null;
    email: string | null;
    linkedId: number | null;
    linkPrecedence: 'primary' | 'secondary';
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
}

export interface IdentifyRequest {
    email?: string | null;
    phoneNumber?: string | null;
}

export interface ConsolidatedContact {
    primaryContatctId: number;
    emails: string[];
    phoneNumbers: string[];
    secondaryContactIds: number[];
}

export interface IdentifyResponse {
    contact: ConsolidatedContact;
}
