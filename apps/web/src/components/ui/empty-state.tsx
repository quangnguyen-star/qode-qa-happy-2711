import { Button } from "./button";

export interface EmptyStateAction {
  label: string;
  onClick?: () => void;
  href?: string;
}

export interface EmptyStateProps {
  title: string;
  body: string;
  action?: EmptyStateAction;
}

export function EmptyState({ title, body, action }: EmptyStateProps) {
  return (
    <div className="empty">
      <h2 className="m-0 text-lg font-semibold">{title}</h2>
      <p className="m-0 text-sm text-[var(--color-muted-foreground)]">{body}</p>
      {action &&
        (action.href ? (
          <Button asChild variant="primary" className="mt-2">
            <a href={action.href}>{action.label}</a>
          </Button>
        ) : (
          <Button type="button" variant="primary" className="mt-2" onClick={action.onClick}>
            {action.label}
          </Button>
        ))}
    </div>
  );
}
