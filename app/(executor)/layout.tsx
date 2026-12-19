import ExecutorShell from '@/app/components/executor/ExecutorShell';

export default function ExecutorLayout({ children }: { children: React.ReactNode }) {
  return <ExecutorShell>{children}</ExecutorShell>;
}
