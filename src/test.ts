/**
 * Comprehensive test script for Bitespeed Identity Reconciliation
 * Run with: npx ts-node src/test.ts
 * (Server must be running separately on port 3000)
 */

const BASE = 'http://localhost:3000/identify';

interface ContactResponse {
    primaryContatctId: number;
    emails: string[];
    phoneNumbers: string[];
    secondaryContactIds: number[];
}

async function post(body: object): Promise<ContactResponse> {
    const res = await fetch(BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const json = (await res.json()) as { contact: ContactResponse } | { error: string };
    if ('error' in json) throw new Error(json.error);
    return json.contact;
}

function assert(condition: boolean, msg: string) {
    if (condition) {
        console.log(`  ✅  PASS: ${msg}`);
    } else {
        console.error(`  ❌  FAIL: ${msg}`);
        process.exitCode = 1;
    }
}

async function runTests() {
    console.log('\n╔══════════════════════════════════════════════════════╗');
    console.log('║   BITESPEED IDENTITY RECONCILIATION — TEST SUITE    ║');
    console.log('╚══════════════════════════════════════════════════════╝\n');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 1 — Brand new contact
    // ──────────────────────────────────────────────────────────────────────────
    console.log('── Scenario 1: Create brand-new primary contact ──');
    const s1 = await post({ email: 'lorraine@hillvalley.edu', phoneNumber: '123456' });
    const lorraineId = s1.primaryContatctId;
    assert(typeof lorraineId === 'number' && lorraineId > 0, 'primaryContatctId is a positive number');
    assert(s1.emails[0] === 'lorraine@hillvalley.edu', 'Primary email is lorraine');
    assert(s1.phoneNumbers[0] === '123456', 'Primary phone is 123456');
    assert(s1.secondaryContactIds.length === 0, 'No secondaries yet');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 2 — Secondary contact creation
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 2: Create secondary (mcfly + same phone) ──');
    const s2 = await post({ email: 'mcfly@hillvalley.edu', phoneNumber: '123456' });
    assert(s2.primaryContatctId === lorraineId, `Primary is still lorraine (id=${lorraineId})`);
    assert(s2.emails[0] === 'lorraine@hillvalley.edu', 'Primary email still lorraine');
    assert(s2.emails.includes('mcfly@hillvalley.edu'), 'mcfly email is included');
    assert(s2.phoneNumbers.length === 1 && s2.phoneNumbers[0] === '123456', 'Only one phone');
    assert(s2.secondaryContactIds.length === 1, 'One secondary exists');

    const mcflySecondaryId = s2.secondaryContactIds[0];

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 3 — Exact duplicates return same result (all spec variants)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 3: All spec lookup variants return same consolidated result ──');

    const variants = [
        { phoneNumber: '123456' },                                // phone only
        { email: 'lorraine@hillvalley.edu' },                    // lorraine only
        { email: 'mcfly@hillvalley.edu' },                       // mcfly only
        { email: 'lorraine@hillvalley.edu', phoneNumber: '123456' }, // full
        { email: 'mcfly@hillvalley.edu', phoneNumber: '123456' },    // full secondary
    ];

    for (const variant of variants) {
        const r = await post(variant);
        assert(r.primaryContatctId === lorraineId, `primaryId correct for ${JSON.stringify(variant)}`);
        assert(r.emails[0] === 'lorraine@hillvalley.edu', `lorraine first for ${JSON.stringify(variant)}`);
        assert(r.secondaryContactIds.includes(mcflySecondaryId), `secondary included for ${JSON.stringify(variant)}`);
    }

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 4 — Two separate primaries that get merged
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 4: Two-primary merge (george + biffsucks) ──');

    // george is older primary
    const s4a = await post({ email: 'george@hillvalley.edu', phoneNumber: '919191' });
    const georgeId = s4a.primaryContatctId;
    assert(s4a.secondaryContactIds.length === 0, 'george starts alone');

    // biffsucks is a separate (newer) primary
    const s4b = await post({ email: 'biffsucks@hillvalley.edu', phoneNumber: '717171' });
    const biffsucksId = s4b.primaryContatctId;
    assert(biffsucksId !== georgeId, 'biffsucks has a different id from george');
    assert(s4b.secondaryContactIds.length === 0, 'biffsucks starts alone');

    // Merge: george's email + biffsucks' phone
    const s4c = await post({ email: 'george@hillvalley.edu', phoneNumber: '717171' });
    assert(s4c.primaryContatctId === georgeId, `Older george (id=${georgeId}) is the winner primary`);
    assert(s4c.emails.includes('george@hillvalley.edu'), 'george email present');
    assert(s4c.emails.includes('biffsucks@hillvalley.edu'), 'biffsucks email present');
    assert(s4c.emails[0] === 'george@hillvalley.edu', 'george email is FIRST');
    assert(s4c.phoneNumbers.includes('919191'), 'george phone present');
    assert(s4c.phoneNumbers.includes('717171'), 'biffsucks phone present');
    assert(s4c.phoneNumbers[0] === '919191', 'george phone is FIRST');
    assert(s4c.secondaryContactIds.includes(biffsucksId), `biffsucks (id=${biffsucksId}) is now secondary`);

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 5 — Looking up a demoted primary is now under the winner
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 5: Demoted biffsucks lookup still goes to george ──');
    const s5 = await post({ email: 'biffsucks@hillvalley.edu' });
    assert(s5.primaryContatctId === georgeId, 'biffsucks lookup returns george as primary');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 6 — Completely new contact (no matches)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 6: Completely new contact ──');
    const s6 = await post({ email: 'stranger@future.com', phoneNumber: '999999' });
    assert(s6.primaryContatctId > 0, 'New contact has a valid id');
    assert(s6.emails[0] === 'stranger@future.com', 'New email correct');
    assert(s6.phoneNumbers[0] === '999999', 'New phone correct');
    assert(s6.secondaryContactIds.length === 0, 'No secondaries for new contact');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 7 — Email-only request
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 7: Email-only new contact ──');
    const s7 = await post({ email: 'emailonly@test.com' });
    assert(s7.primaryContatctId > 0, 'Email-only contact created');
    assert(s7.emails[0] === 'emailonly@test.com', 'Email is correct');
    assert(s7.phoneNumbers.length === 0, 'No phone');
    assert(s7.secondaryContactIds.length === 0, 'No secondaries');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 8 — Phone-only request
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 8: Phone-only new contact ──');
    const s8 = await post({ phoneNumber: '555000' });
    assert(s8.primaryContatctId > 0, 'Phone-only contact created');
    assert(s8.emails.length === 0, 'No email');
    assert(s8.phoneNumbers[0] === '555000', 'Phone is correct');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 9 — null values are treated as missing
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 9: Null values treated as missing ──');
    const s9 = await post({ email: 'lorraine@hillvalley.edu', phoneNumber: null });
    assert(s9.primaryContatctId === lorraineId, 'Null phone treated as missing');

    // ──────────────────────────────────────────────────────────────────────────
    // SCENARIO 10 — Numeric phoneNumber in request (spec says "phoneNumber": number)
    // ──────────────────────────────────────────────────────────────────────────
    console.log('\n── Scenario 10: Numeric phoneNumber in request body ──');
    const s10 = await post({ phoneNumber: 123456 });  // number, not string
    assert(s10.primaryContatctId === lorraineId, 'Numeric phoneNumber matched correctly');

    console.log('\n══════════════════════════════════════════════════════');
    if (process.exitCode === 1) {
        console.log('❌  Some tests FAILED. Check output above.');
    } else {
        console.log('✅  ALL TESTS PASSED!');
    }
    console.log('══════════════════════════════════════════════════════\n');
}

runTests().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
