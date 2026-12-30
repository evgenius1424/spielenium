export const config = { maxDuration: 10 };

const CREDENTIAL_TTL_SECONDS = 24 * 60 * 60;

type IceServer = { urls: string | string[]; username?: string };

export async function GET(request: Request): Promise<Response> {
  const keyId = process.env.TURN_KEY_ID;
  const token = process.env.TURN_KEY_API_TOKEN;
  const site = request.headers.get("sec-fetch-site");
  if (!keyId || !token || (site && site !== "same-origin")) return reply([]);

  const response = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_SECONDS }),
    },
  );
  if (!response.ok) return reply([]);
  const { iceServers } = (await response.json()) as { iceServers: IceServer[] };
  return reply(
    iceServers.filter((server) => server.username).map(withoutPort53),
  );
}

function reply(iceServers: IceServer[]): Response {
  return Response.json(
    { iceServers },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function withoutPort53(server: IceServer): IceServer {
  const urls = [server.urls].flat().filter((url) => !/:53(\?|$)/.test(url));
  return { ...server, urls };
}
