# Pilot acceptance checklist
- [ ] OTP login succeeds for DGM and supervisor phones.
- [ ] Unprovisioned phone cannot access data after OTP verification.
- [ ] KK Road supervisor cannot read VC Road statements.
- [ ] VC Road supervisor cannot read KK Road statements.
- [ ] Supervisor can submit a weekly statement only for assigned road.
- [ ] Basic wages calculate at ₹850 × attendance days.
- [ ] Grass allowance calculates at ₹150 × grass-cutting days.
- [ ] Grass days greater than attendance days are blocked.
- [ ] Deductions are included in net payable.
- [ ] DGM can see both roads and approve/reject submissions.
- [ ] Approved/rejected state is reflected on refresh.
- [ ] Mobile layout tested on Android devices.
- [ ] PDF printout checked against payroll records.


## Confirmed access configuration
- Primary DGM login mobile: +91 88483 11208 (Phone OTP).
- Five site supervisors: role `supervisor`, road access `ALL` (KK Road and VC Road).
- DGM administrator: role `admin`, road `ALL`.
- Confirm each user's Firebase Authentication UID before provisioning their Firestore profile.
