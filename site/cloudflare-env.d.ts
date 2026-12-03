declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    TORRE_ADMIN_EMAILS?: string;
  }
}
