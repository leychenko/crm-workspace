import './globals.css';
import './reference-design.css';
import './motion-finish.css';
import './reel-v3-directions.css';
import './premium-v4.css';
import './restore-v5.css';
import './follow-up.css';
import './workspace.css';

export const metadata = {
  title: 'Client Workspace — CRM Platform',
  description: 'CRM-платформа для клієнтів BrokerAudit, заявок SyncAI та аналітики.',
};

export default function RootLayout({ children }) {
  return <html lang="uk"><body>{children}</body></html>;
}
