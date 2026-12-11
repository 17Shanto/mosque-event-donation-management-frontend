# Mosque Donation & Event Ledger System

## live Link: http://34.238.138.29/
Spuer Admin Login: You can explore it:
```json
{
  "phoneNumber": "1783491336",
  "password": "7193shanto@"
}
```

A multi-tenant web application designed to manage mosque donation events, track contributions with a structured ledger system, and coordinate role-based access across multiple mosques.

## Overview

This platform enables multiple mosques to register and manage their own donation drives and financial records independently. A **Super Admin** oversees onboarding by approving **Mosque Admins**, each **Mosque Admin** manages their local user base and events, and assigned **General Users** record donation entries that can be compiled and printed as a formal ledger.

## Key Features

* **Multi-Mosque Support:** Multiple mosques can register with their institutional details and operate with isolated data and workflows.
* **Role-Based Access Control (RBAC):** Clear permission boundaries across three user roles—**Super Admin**, **Mosque Admin**, and **General User**.
* **Admin Approval Workflow:** Mosque Admins submit registration along with mosque details, awaiting Super Admin approval before activating full mosque operations.
* **User Base Management:** Mosque Admins can approve, manage, and control General Users registered under their specific mosque.
* **Event Creation & Assignment:** Mosque Admins can create donation events and assign General Users to handle entries for those events.
* **Donation Entry & Ledger Tracking:** Assigned General Users record donation entries under active events, feeding into a structured ledger for transparent accounting.
* **Printable Ledger:** Mosque Admins can generate and print formatted donation ledgers for record-keeping, audits, or community transparency.

## User Roles & Responsibilities

| Role | Key Capabilities |
| :--- | :--- |
| **Super Admin** | Reviews and approves/manages Mosque Admin registrations and oversees platform-wide mosque onboarding. |
| **Mosque Admin** | Registers mosque details, manages General Users under their mosque, creates donation events, assigns General Users to events, and prints ledgers. |
| **General User** | Registers under a mosque, receives event assignments, and records donation entries for assigned events. |

## Typical Workflow

1. **Mosque Registration & Approval:** A Mosque Admin registers with mosque details, and the Super Admin approves the account.
2. **User Onboarding:** General Users register under their chosen mosque and are managed by the Mosque Admin.
3. **Event Setup & Assignment:** The Mosque Admin creates a donation event and assigns General Users to it.
4. **Entry & Ledger Printing:** Assigned General Users enter donations during the event, and the Mosque Admin prints the resulting ledger.

## Tech Stack

* **Frontend:** `[ Next.js / Tailwind CSS]`
* **Backend:** `[NestJS]`
* **Database & ORM:** `[Prisma]`
