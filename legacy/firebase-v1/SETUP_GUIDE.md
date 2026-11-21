# RICK Package B – Centralised Labour Manager

## What is included
- Mobile-first installable web app (PWA shell)
- Firebase Phone OTP authentication
- Firestore cloud database
- Role-based access: DGM sees both roads; all five supervisors can view and enter records for both roads
- DGM/Admin dashboard, approval/rejection workflow
- Weekly attendance and wage calculations
- CSV export is not included in this first cloud build; browser print/save-to-PDF is available for statements via print.

## Business rules
- Basic wage: ₹850 per attendance day
- Grass-cutting allowance: additional ₹150 per grass-cutting day
- Attendance: Monday to Saturday
- Up to 10 workers per weekly statement
- Grass-cutting days cannot exceed attendance days
- Net payable = attendance days × 850 + grass-cutting days × 150 − deductions

## Important deployment requirement
This package is a deploy-ready source project, not a live hosted service. A Firebase project owned by INKEL/RICK and its authorised administrator must be configured and deployed. No Firebase credentials, OTP SMS quota, domain or cloud account were supplied, so the app cannot be truthfully represented as live or sending OTPs yet.

## 1. Create Firebase project
1. Create a Firebase project in an organisation-controlled Google account.
2. Add a Web App and copy its Firebase config.
3. In `public/app.js`, replace the `firebaseConfig` placeholder values with the real values.
4. Enable Authentication > Sign-in method > Phone.
5. Add the final hosting domain under Authentication > Settings > Authorized domains.
6. Create Firestore Database in production mode and deploy `firestore.rules`.
7. Configure SMS/phone authentication billing and quotas as required by Firebase in your region.

## 2. Deploy hosting and rules
Install Node.js and Firebase CLI, then run from this folder:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only hosting,firestore:rules
```

## 3. Provision first DGM admin
For security, the app does not let a user promote themselves to admin.
1. Sign in once using the primary DGM mobile number **+91 88483 11208** after Phone Auth is enabled.
2. In Firebase Console > Authentication, copy that user's UID.
3. In Firestore, create document `users/{UID}` with:
```json
{
  "name": "DGM",
  "role": "admin",
  "road": "ALL",
  "active": true,
  "phoneNumber": "+918848311208"
}
```
4. Sign out and sign back in. The Administration tab will now appear.

## 4. Add supervisors
1. Each supervisor signs in once using their own mobile OTP.
2. Copy their UID from Firebase Authentication.
3. DGM uses Administration to add a profile, or an authorised Firebase admin creates:
```json
{
  "name": "Supervisor Name",
  "role": "supervisor",
  "road": "ALL",
  "active": true
}
```
For each of the five supervisors, use `road: "ALL"` to permit access to both KK Road and VC Road. Keep `role: "supervisor"`; do not give supervisor accounts admin privileges. The Administration screen can assign `ALL` to supervisor accounts.

## 5. Operational safeguards before rollout
- Use organisation-owned Firebase and domain, not a personal account.
- Test OTP delivery and costs in Kerala with a small authorised pilot group.
- Verify role assignment and access restrictions using separate test accounts.
- Confirm attendance and wage statements with HR/Finance before payroll use.
- Set a retention, backup and access-revocation procedure.
- This first release uses Firebase client-side data access protected by Firestore rules. A production rollout should add audit logs, immutable approval history, duplicate-week prevention, CSV/PDF server reports, backups and formal UAT.

## Data model
- `users/{uid}`: name, role (`admin` or `supervisor`), road (`ALL`, `KK Road`, `VC Road`), active
- `statements/{id}`: road, section, week, supervisor, submittedBy, workers, totals, status, timestamps

## Known first-release limitations
- No live hosting or Firebase project has been provisioned.
- DGM approval/rejection is implemented; payment marking and bank/payment integration are not.
- Offline entry sync is not implemented. OTP login and cloud submissions require internet.
- All five supervisors are configured for both roads (`road: "ALL"`); DGM retains full administrative access.
- The app supports up to 10 labourers per statement.
