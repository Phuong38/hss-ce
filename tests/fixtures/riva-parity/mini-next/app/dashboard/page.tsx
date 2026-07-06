import Link from 'next/link';

export default function DashboardPage() {
  return (
    <div>
      <h1>Dashboard</h1>
      <Link href="/settings">Settings</Link>
      <Link href="/users">Users</Link>
    </div>
  );
}
