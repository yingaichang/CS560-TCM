# Software connection repairs

The dashboard inventory is the inspection baseline. Work follows dependencies: authorization and atomic writes, record associations, receiving management screens, audit events, then recovery and verification.

## Implemented scope

- Explicit administrative encounter assignment grants the selected provider patient access in the same audited transaction. Providers must retain both assignment and active access to read the queue or write notes/treatments. Assignment cannot replace the provider after documentation exists.
- Patient and intake creation use actor-scoped submission keys. Identical retries return the saved record; changed data with a reused key is rejected. Repeated intake selections are deduplicated.
- Development clinical workflow supports draft version checks, author-only explicit signing, immutable signed notes, recording treatment against an assigned signed encounter, atomically creating a linked billing draft, internal billing review, medication reconciliation and stopping a recorded medication. Completion requires a signed note and updates the linked appointment. These actions never charge a card, submit insurance, issue a prescription or assert actual care delivery.
- Clinical writes remain disabled in production, matching the existing development-only policy. Production screens can read permitted saved records. Enabling real clinical writes needs a separate production workflow decision.
- Overview, patient directory, notes, treatments, medication, billing and document-index screens read saved authorized records. Failed/empty queries no longer substitute fictional patients or claim fixed demonstration totals. Document indices do not assert that a storage object is downloadable.
- Existing administration entry points are retained: both patient creation forms send submission identifiers; patient profile edits reject stale versions; the appointment edit page now loads and saves a real appointment with version checks; patient history pages show saved encounters and route clinical edits to the assigned-provider workflow. New booking opens the established public booking form rather than a disabled placeholder. No sample record links are treated as saved history.
- Contact delivery and appointment notifications persist state and audit events, use bounded SMTP operations, prevent concurrent duplicate attempts, expose explicit management retries and keep saved business records when notification fails. SMTP acceptance is distinguished from inbox delivery. Timeouts, ambiguous results and partial recipient acceptance remain unknown and cannot be blindly retried. Stuck sending states require provider investigation, not automatic resend.
- The administration user page reads actual local account mappings with administrator-only access and an audit event. It does not assert that local role values describe current Clerk activation or override external roles. Account creation, deactivation and role synchronization remain unavailable until the cross-service identity mapping and recovery design is specified.
- The former “send AI questionnaire” action only changed appointment status. It is disabled and its unsupported status is rejected. Appointment notes are labeled as notes, not completed intake questionnaires.
- Checkout retries use a stable Stripe submission key. TWD checkout amounts are converted to minor units, as required by [Stripe currency documentation](https://docs.stripe.com/currencies#special-cases). Signed payment events must match an existing registration, topic, amount, currency and payment mode. Mismatches require review; missing records request event retry; duplicate events are suppressed; late failures cannot downgrade a paid registration. A successful browser redirect never proves payment.
- Booking validates input and real calendar dates, rechecks closure under the shared transaction lock and retains the unique provider/date/time conflict constraint. Holiday imports serialize their existence check and inserts. No existing valid records are merged by name or phone.

## Verification boundary

`scripts/test-software-connections.cjs` refuses all databases except an explicitly enabled isolated `synthetic_connections` database at host `synthetic-db`. Run in a Docker `--internal` network with a disposable PostgreSQL container, tmpfs data and no public ports or production volumes. The suite loads real handlers and persistence/audit services. Identity actors, SMTP responses and Stripe checkout responses are fictional fixtures. Stripe signature checks use locally signed fixture events through the actual SDK. This proves software behavior, not external identity, message delivery, hardware operation or actual payment.

The suite covers replay and payload conflicts, concurrent duplicate treatment requests, revoked access, immutable notes, linked billing and appointment completion, receiving management queries, billing-role data boundaries, production write rejection, rollback of both records and audit events, notification rejection/timeout recovery, checkout amount conversion, signed event mismatch/replay/order handling, booking conflicts and final audit-chain verification.

## Outstanding dependencies

- Public domain routing: the 2026-12-07 read-only check confirmed HTTP 200 and matching Ubuntu/public JavaScript and CSS fingerprints. Runtime health does not prove provider callbacks or every business workflow.
- SMTP/Stripe authentication: retain truthful live probe results. The user chose to update private Ubuntu settings themselves; this work does not copy local credentials.
- Clerk/Stripe webhooks: signing configuration and actual provider event delivery are independently required; fixtures do not verify these.
- SMS and scanner hardware: need the provider contract, credentials and real delivery/hardware verification. Never replace them with a successful stub in the live dashboard.
- AI/voice interview: no configured analysis/transcription service, collection/consent contract or clinical review specification.
- Student/patient portals, course entitlements and credits: no authorized person-to-registration mapping or completion/credit rules. An email resemblance is not identity proof.
- Account mutations: need durable reconciliation of Clerk identity and local roles, self-lockout/last-administrator rules and recovery behavior. A local user row alone is insufficient to safely create, disable or change an external identity.

No database schema changes, production data seeding, credential transfers or upstream routing changes are part of these repairs.

## Prepared integration boundaries and test center

See [Architecture Test Center and integration contracts](architecture-test-center.md) for every unavailable device/service's send/receive requirements, exact versioned JSON schemas, signed receipt-only endpoints, administrator authorization, five test outcomes and the development-only simulation flag. Simulations retain the source **Development Simulation** in safe audit metadata and never promote a real device, identity, payment or delivery connection to success.

## Independent workflow connection verification

Last isolated run: 2026-12-07T05:25:56.337Z. Nine workflows and 50 separately assessed connections. {"connected":35,"partly_connected":9,"planned":6}.

The full machine-readable report is [workflowConnectionVerification.json](../src/data/workflowConnectionVerification.json). Each row includes its components, exchanged information, source references, six stage outcomes, named cases, timestamp, safe error and remaining requirement. Connected means complete evidence within the explicitly stated isolated application scope; it never establishes real hardware, browser identity, message delivery or payment. Signed receipt adapters are tested only as receipt/audit software (`applied=false`), and remain disabled in production.

The application handlers write fictional records into a disposable PostgreSQL database on a Docker internal network with tmpfs data and no production volumes or provider calls. Receiving components execute their real initial effects against those handlers and are rendered to verify persisted results. This is not a full browser click-through. Local Clerk/Stripe signatures use their actual verifiers with fictional keys. Negative assertions cover denial, unavailable configuration, stale versions, invalid signatures, consumed grants, replay/conflict, rollback and safe failure.

Code evidence alone and aggregate suite success cannot promote a connection. All six stages require an executed case or an explicit justified Not Applicable. A canonical SHA-256 fingerprint of application/test sources binds evidence to the tested version; changed code, missing stages/cases, duplicate IDs or invalid provenance remove Connected. Existing kiosk batch artifacts cannot overwrite per-connection test times. Real read-only observations are shown separately; failed mail/Stripe authentication affects only their corresponding connections, and successful probes cannot claim an executed migration or business workflow.

| Connection | Isolated status | Last test (UTC) | Incomplete stages |
|---|---|---|---|
| `patient-entry` | connected | 2026-12-07T05:25:53.962Z | None within stated scope |
| `patient-save` | connected | 2026-12-07T05:25:53.962Z | None within stated scope |
| `clinical-write` | connected | 2026-12-07T05:25:54.173Z | None within stated scope |
| `clinical-persist` | connected | 2026-12-07T05:25:54.173Z | None within stated scope |
| `booking-submit` | connected | 2026-12-07T05:25:54.331Z | None within stated scope |
| `booking-save` | connected | 2026-12-07T05:25:54.331Z | None within stated scope |
| `booking-manage` | connected | 2026-12-07T05:25:54.331Z | None within stated scope |
| `booking-patient` | connected | 2026-12-07T05:25:54.332Z | None within stated scope |
| `holiday-management` | connected | 2026-12-07T05:25:54.428Z | None within stated scope |
| `contact-submit` | connected | 2026-12-07T05:25:54.495Z | None within stated scope |
| `contact-storage` | connected | 2026-12-07T05:25:54.495Z | None within stated scope |
| `payment-request` | connected | 2026-12-07T05:25:54.560Z | None within stated scope |
| `payment-registration` | connected | 2026-12-07T05:25:54.560Z | None within stated scope |
| `registration-persist` | connected | 2026-12-07T05:25:54.560Z | None within stated scope |
| `identity-session` | partly_connected | 2026-12-07T05:25:54.743Z | finalResult: Not Tested |
| `kiosk-request` | connected | 2026-12-07T05:25:54.980Z | None within stated scope |
| `kiosk-save` | connected | 2026-12-07T05:25:54.980Z | None within stated scope |
| `checkin-encounter` | connected | 2026-12-07T05:25:54.980Z | None within stated scope |
| `kiosk-sms` | partly_connected | 2026-12-07T05:25:54.980Z | finalResult: Not Tested |
| `test-center-access` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `test-center-simulation` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `test-center-live` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-scanner` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-sms` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-voice` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-learning` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-storage` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `adapter-measurements` | connected | 2026-12-07T05:25:55.150Z | None within stated scope |
| `booking-notify` | partly_connected | 2026-12-07T05:25:55.273Z | finalResult: Not Tested |
| `contact-mail` | partly_connected | 2026-12-07T05:25:55.337Z | finalResult: Not Tested |
| `payment-platform` | partly_connected | 2026-12-07T05:25:55.384Z | finalResult: Not Tested |
| `payment-callback` | partly_connected | 2026-12-07T05:25:55.420Z | finalResult: Not Tested |
| `identity-role` | partly_connected | 2026-12-07T05:25:55.498Z | finalResult: Not Tested |
| `guard-storage` | partly_connected | 2026-12-07T05:25:55.498Z | finalResult: Not Tested |
| `admin-guard` | partly_connected | 2026-12-07T05:25:55.498Z | finalResult: Not Tested |
| `patient-audit` | connected | 2026-12-07T05:25:55.588Z | None within stated scope |
| `kiosk-audit` | connected | 2026-12-07T05:25:55.653Z | None within stated scope |
| `contact-audit` | connected | 2026-12-07T05:25:55.718Z | None within stated scope |
| `checkout-audit` | connected | 2026-12-07T05:25:55.766Z | None within stated scope |
| `business-audit` | connected | 2026-12-07T05:25:55.824Z | None within stated scope |
| `webhook-audit` | connected | 2026-12-07T05:25:55.889Z | None within stated scope |
| `audit-storage` | connected | 2026-12-07T05:25:55.944Z | None within stated scope |
| `audit-view` | connected | 2026-12-07T05:25:56.008Z | None within stated scope |
| `clinical-read` | connected | 2026-12-07T05:25:56.334Z | None within stated scope |
| `clinical-ai` | planned | 2026-12-07T05:25:56.335Z | record: Not Tested, managementScreen: Not Tested, audit: Not Tested, finalResult: Not Tested |
| `portal-entitlements` | planned | 2026-12-07T05:25:56.335Z | record: Not Tested, managementScreen: Not Tested, audit: Not Tested, finalResult: Not Tested |
| `account-management` | planned | 2026-12-07T05:25:56.336Z | record: Not Tested, managementScreen: Not Tested, audit: Not Tested, finalResult: Not Tested |
| `ubuntu-application` | planned | Not Tested | service: Planned, record: Planned, managementScreen: Planned, audit: Planned, finalResult: Not Tested, negativeCase: Planned |
| `ubuntu-database` | planned | Not Tested | service: Planned, record: Planned, managementScreen: Planned, audit: Planned, finalResult: Not Tested, negativeCase: Planned |
| `database-migration` | planned | Not Tested | service: Planned, record: Planned, managementScreen: Planned, audit: Planned, finalResult: Not Tested, negativeCase: Planned |
