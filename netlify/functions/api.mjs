import { getStore } from "@netlify/blobs";
import { createHandler } from "../../lib/handler.mjs";

export default createHandler((name) => getStore({ name, consistency: "strong" }));

export const config = { path: "/api/*" };
