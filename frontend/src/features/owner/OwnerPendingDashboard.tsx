import type { User } from '../../api';

type OwnerPendingDashboardProps = {
  user: User;
};

export function OwnerPendingDashboard({ user }: OwnerPendingDashboardProps) {
  return (
    <main className="dashboard-page">
      <section className="dashboard-hero owner-hero">
        <div>
          <p className="eyebrow">VENUE OWNER ACCOUNT</p>
          <h1>Application under review</h1>
          <p>Hi {user.name}, your separate owner account is waiting for administrator approval.</p>
        </div>
        <div className="dashboard-stat"><b>Pending</b><span>Account status</span></div>
      </section>
      <section className="dashboard-panel" id="owner-pending-status">
        <p>Once approved, sign in again to manage your venue and its bookings. Player accounts and owner accounts are kept separate.</p>
      </section>
    </main>
  );
}
