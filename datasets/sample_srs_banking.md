# Banking & Payments System — Software Requirements Specification

1. The system shall allow new customers to open an account after completing Aadhaar/PAN or national ID e-KYC verification.
2. The system shall authenticate customers using username, password, and SMS or authenticator-app OTP before account access.
3. The system shall lock online banking access for 30 minutes after 3 consecutive failed login or MPIN attempts.
4. The system may automatically log out inactive banking sessions after some time.
5. The system shall display real-time account balances, account numbers (masked), and the last 20 transactions on the home screen.
6. The system shall allow customers to download monthly account statements in digitally signed PDF and CSV formats.
7. The system shall validate beneficiary account numbers and IFSC/routing codes before adding a new payee.
8. The system shall enforce a 4-hour cooling period with a Rs. 25,000 limit after adding a new beneficiary.
9. The system shall support instant domestic fund transfers via UPI, IMPS, NEFT, and RTGS channels.
10. The system should complete domestic fund transfers fast and provide a clear confirmation receipt.
11. The system shall verify sufficient available balance and daily transfer limits before executing any debit instruction.
12. The system shall ensure atomic ACID database transactions so debits and credits never enter a partial failure state.
13. The system shall block international card transactions unless explicitly enabled by the cardholder in card controls.
14. The system shall allow cardholders to temporarily freeze, unfreeze, or permanently block lost debit and credit cards within 2 seconds.
15. The system shall trigger real-time fraud scoring and require step-up OTP verification for transactions exceeding Rs. 50,000.
16. The system shall send instant SMS and email alerts within 10 seconds for every debit or credit above Rs. 1.
17. The system shall allow customers to schedule recurring utility bill payments and standing instructions with start and end dates.
18. The system shall process scheduled standing instructions daily at 06:00 UTC and retry failed debits once after 12 hours.
19. The system shall allow customers to raise a disputed transaction ticket with transaction ID, amount, and supporting evidence.
20. The system shall track chargeback resolution SLAs and notify customers on status transitions within 24 hours.
21. The system shall calculate interest accruals daily at 23:59 UTC and credit savings interest quarterly.
22. The system should provide an easy and user-friendly loan EMI calculator and loan application portal.
23. The system shall allow branch managers to approve or reject loan applications above Rs. 500,000 using dual-maker-checker workflow.
24. The system shall reject any loan disbursement if the applicant credit risk check or maker-checker sign-off is incomplete.
25. The system shall enforce a zero-exception daily ATM withdrawal cap of Rs. 20,000 across all account tiers.
26. The system shall allow premium wealth-tier accounts to withdraw up to Rs. 100,000 per day without restrictions.
27. The system shall encrypt all cardholder PAN and CVV payloads in transit using TLS 1.3 and never store raw CVV values.
28. The system shall encrypt sensitive customer PII at rest using AES-256-GCM with hardware security module (HSM) key rotation every 90 days.
29. The system shall hash customer passwords and MPINs using Argon2id with unique cryptographic salts.
30. The system shall enforce Role-Based Access Control (RBAC) separating Customer, Teller, Branch Manager, Auditor, and System Admin privileges.
31. The system shall require hardware security key MFA for all administrative and treasury operations.
32. The system shall prevent SQL injection, CSRF, and replay attacks through idempotency keys and strict Pydantic payload validation.
33. The system shall log every login, failed OTP, beneficiary addition, and fund transfer in an append-only immutable audit ledger.
34. The system shall retain financial audit trails and transaction ledgers for a minimum of 7 years per regulatory compliance.
35. The system shall ensure database backup at regular intervals.
36. The system shall replicate core ledger databases synchronously across three availability zones with RPO equal to 0 and RTO under 5 minutes.
37. The system shall maintain 99.99% uptime availability for core payment switching and UPI endpoints.
38. The system shall respond to balance inquiry and mini-statement API requests within 250ms at p95 under 2,000 concurrent users.
39. The system shall support throughput of at least 1,500 payment transactions per second without queue backlog.
40. The system shall comply with WCAG 2.1 Level AA accessibility standards for web and mobile banking portals.
41. The system shall expose an ISO 20022 compliant webhook notification service for merchant payment settlements.
42. The system shall provide adequate error messages when payment gateways are temporarily unreachable.
43. The system shall maintain detailed logs for all backend reconciliation errors and settlement retries.
44. The system shall allow compliance officers to export suspicious transaction reports (STR) in encrypted XML format.
45. The system shall enforce automatic API token expiration after 15 minutes and require refresh token rotation.
