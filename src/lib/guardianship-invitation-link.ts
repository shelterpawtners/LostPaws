export const invitationPath = "/guardianship/invite";
const invitationHash = /^#invite=([0-9a-f]{64})$/;

export function invitationToken(hash: string) {
  const match = invitationHash.exec(hash);
  return match?.[0] === hash ? match?.[1] : undefined;
}

export function invitationReturn(token: string) {
  return `${invitationPath}#invite=${token}`;
}
