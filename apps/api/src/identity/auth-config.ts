export function assertProductionAuthDisabled(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.NODE_ENV === "production" && env.AUTH_ENABLED === "true") {
    throw new Error(
      "Authentication cannot be enabled in production until the provider, jurisdiction, and security policy are approved.",
    );
  }
}
