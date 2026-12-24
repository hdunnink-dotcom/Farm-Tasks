import { randomUUID } from "node:crypto";
import { GMAIL_SEND_SCOPE, GoogleConnectors, googleConnectionStatus } from "./google-connectors";

export type MailFile = { name: string; type: string; content: Uint8Array };
export type FarmMail = { to: string[]; subject: string; text: string; files?: MailFile[] };

const ADDRESS = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;

/** Text for a header line: one line, encoded when it is not plain ASCII. */
function header(value: string): string {
  const line = value.replace(/[\r\n]+/g, " ").trim();
  return /^[\x20-\x7e]*$/.test(line) ? line : `=?UTF-8?B?${Buffer.from(line, "utf8").toString("base64")}?=`;
}

const lines76 = (base64: string) => base64.replace(/.{76}(?=.)/g, "$&\r\n");

/** The raw message Gmail sends. */
export function buildMail(mail: FarmMail, boundary = `farm-${randomUUID()}`): string {
  const to = mail.to.map((address) => address.trim());
  if (!to.length || to.some((address) => !ADDRESS.test(address))) throw new Error("An email address is missing or not right.");
  const top = [`To: ${to.join(", ")}`, `Subject: ${header(mail.subject)}`, "MIME-Version: 1.0"];
  const text = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", lines76(Buffer.from(mail.text, "utf8").toString("base64"))];
  if (!mail.files?.length) return [...top, ...text, ""].join("\r\n");
  const files = mail.files.flatMap((file) => {
    const name = header(file.name.replace(/"/g, "'"));
    return [
      `--${boundary}`, `Content-Type: ${file.type}; name="${name}"`, `Content-Disposition: attachment; filename="${name}"`,
      "Content-Transfer-Encoding: base64", "", lines76(Buffer.from(file.content).toString("base64")),
    ];
  });
  return [...top, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", `--${boundary}`, ...text, ...files, `--${boundary}--`, ""].join("\r\n");
}

/** Whether Harnold has reconnected Google with the permission to send. */
export async function canSendMail(): Promise<boolean> {
  const status = await googleConnectionStatus();
  return status.connected && status.scopes.split(/\s+/).includes(GMAIL_SEND_SCOPE);
}

/** Sends from the farm's connected Google account. */
export async function sendFarmMail(mail: FarmMail): Promise<void> {
  const raw = Buffer.from(buildMail(mail), "utf8").toString("base64url");
  const response = await new GoogleConnectors().proxy("google-mail", "/gmail/v1/users/me/messages/send", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ raw }),
  });
  if (!response.ok) throw new Error(`Gmail did not send the email (${response.status}).`);
}
