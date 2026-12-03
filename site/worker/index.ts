import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { configured as arboConfigured, syncArbo } from "../lib/arbo";

// O painel /admin confia nos cabeçalhos de identidade "oai-*", que só a plataforma Sites injeta.
// Em qualquer outra hospedagem (Cloudflare direto) um visitante poderia forjá-los, então são
// descartados, a menos que SITES_TRUSTED_IDENTITY="true" declare que a plataforma os controla.
function withoutForgedIdentity(request: Request, env: any) {
  if (env.SITES_TRUSTED_IDENTITY === "true") return request;
  const names = [...request.headers.keys()].filter(name => name.toLowerCase().startsWith("oai-"));
  if (!names.length) return request;
  const headers = new Headers(request.headers);
  for (const name of names) headers.delete(name);
  return new Request(request, { headers });
}


const worker = {
  // Gatilho agendado (cron) da Cloudflare: mantém a cópia dos imóveis da Arbo atualizada.
  async scheduled(_event: unknown, env: any) {
    if (arboConfigured(env)) await syncArbo(env);
  },
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    request = withoutForgedIdentity(request, env);
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
