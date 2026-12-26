/** Source fixtures for the clause indexer. Offsets are deliberately exercised against Unicode text. */
export const allClauseFamiliesFixture = `AGREEMENT PARTIES
This agreement is made between North Star Studio LLC and Riverbend Works Ltd., each a party and together the parties.

1. Confidentiality
The receiving party shall keep Confidential Information confidential and shall not disclose it to any person.

2. Term
The term of this agreement begins on the effective date and continues for one year.

3. Termination
Either party may terminate this agreement on thirty days' written notice.

4. Indemnification
Provider will indemnify and hold harmless Customer from third-party claims.

5. Limitation of Liability
Aggregate liability shall not exceed the fees paid in the prior twelve months.

6. Intellectual Property
Customer owns all deliverables created under this agreement.

7. Non-Solicitation
For six months, neither party will solicit any employee of the other party.

8. Payment
Customer will pay invoices within thirty days.

9. Renewal
This agreement will automatically renew for successive one-year terms.

10. Governing Law
This agreement is governed by the laws of New York.

11. Dispute Resolution
Any dispute will be resolved by mediation before litigation.

12. Amendments
Any amendment must be in a writing signed by both parties.

13. Notices
Written notice must be delivered to the notice address listed above.`;

export const repeatedAndUnicodeFixture = `CONFIDENTIALITY
The parties shall protect confidential information. The café résumé and 🧭 records remain private.

Confidentiality
Each party shall not disclose confidential information to outsiders.

Payment
Client shall pay approved invoices within 14 days.`;

export const unnumberedProseFixture = `This agreement is between Alba Design and Cedar Retail. Each party will protect confidential information and will not disclose it outside the project. The agreement begins on the effective date and continues for twelve months. Either party may terminate this agreement with thirty days of notice. The provider will indemnify and hold harmless the customer for third party claims. Total liability shall not exceed the fees paid. Customer owns the work product and all deliverables. Neither party may solicit employees for six months. Customer shall pay invoices within twenty days. This contract automatically renews for another year unless either side gives notice. This agreement is governed by the laws of Oregon. Any dispute will be resolved by arbitration in Portland. Any amendment must be signed by both parties. Written notice must be sent to each party's address.`;

export const thinInputFixtures = {
  empty: '',
  short: 'The parties agree to keep information confidential.',
  headingsOnly: 'PARTIES\nCONFIDENTIALITY\nTERM\nTERMINATION\nPAYMENT\nGOVERNING LAW',
};

export const expectedFamilies = [
  'parties', 'confidentiality', 'term', 'termination', 'indemnity', 'limitation-of-liability',
  'ip-ownership', 'non-compete-solicit', 'payment', 'renewal', 'governing-law',
  'dispute-resolution', 'amendments', 'notices',
] as const;
