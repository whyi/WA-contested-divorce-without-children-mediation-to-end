# Spec 151: Account-only attempt grants

This additive specification amends Spec 36's case-scoped credit provisioning.
An authorized local-test grant may be held on the account without creating a
case. A positive account-only package grant enables the existing paid entitlement.

On explicit case creation, including creation through a materials upload, assign
pending positive account package grants to that case in the same transaction.
Preserve the existing account lock, prevent repeat assignment, and roll back
assignment if case creation fails. Do not assign another account's grants.

The first successful finalization remains free. Two additional credits therefore
allow exactly three successful finalizations. This does not change checkout
catalogs, charge a payment method, or create a case during account provisioning.
