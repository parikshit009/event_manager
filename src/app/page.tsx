import InviteDashboard from '@/components/InviteDashboard';
import AuthShell from '@/components/AuthShell';
import { getCurrentUser } from '@/lib/auth';

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) {
    return <AuthShell />;
  }
  return <InviteDashboard currentUser={user} />;
}
