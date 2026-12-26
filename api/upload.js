import { handleUpload } from "@vercel/blob/client";
import { json, route, session } from "./_lib.js";

// Big receipts (over ~4 MB) go straight from the phone to storage; this only hands out a short-lived upload ticket.
export const POST = route(async (request) => {
  const body = await request.json();
  const result = await handleUpload({
    body, request,
    onBeforeGenerateToken: async (pathname, clientPayload) => {
      const fake = new Request(request.url, { headers: { authorization: "Bearer " + (clientPayload || "") } });
      if (!(await session(fake))) throw new Error("Please log in again.");
      if (!pathname.startsWith("ledger/receipts/")) throw new Error("Bad path.");
      return {
        allowedContentTypes: ["application/pdf", "image/*"],
        maximumSizeInBytes: 40 * 1024 * 1024,
        addRandomSuffix: true,
      };
    },
  });
  return json(result);
});
