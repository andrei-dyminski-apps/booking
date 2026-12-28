/**
 * Every spec boots with the `storage` container of the root docker-compose.yml, on a bucket
 * of the specs' own, whatever the root `.env` names: that may be a real bucket, and a spec
 * writes to the one it is given and deletes from it. Jest runs this before each spec file
 * is loaded (`setupFiles`), so it is in place when `AppModule` reads the environment.
 */
Object.assign(process.env, {
  STORAGE_BUCKET: "staydesk-photos-test",
  STORAGE_REGION: "us-east-1",
  STORAGE_ACCESS_KEY_ID: "staydesk-local",
  STORAGE_SECRET_ACCESS_KEY: "staydesk-local-secret",
  STORAGE_ENDPOINT: "http://localhost:9000",
});

export {};
