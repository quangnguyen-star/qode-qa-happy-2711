import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** The home page footer: the version the API reports. Shows nothing while loading, a short plain message if the request fails. */
export function ApiVersionFooter() {
  const version = useQuery({ queryKey: ["api-version"], queryFn: api.version });
  if (version.isPending) return null;
  const reported = typeof version.data?.version === "string" ? version.data.version : null;
  return (
    <footer data-testid="api-version" className="lh-small lh-version">
      {reported ? `API version ${reported}` : "API version unavailable"}
    </footer>
  );
}
