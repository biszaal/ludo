// The handler lives in callback.ts so it can be tested without starting a server.
import { handleCallback } from "./callback.ts";

Deno.serve(handleCallback);
