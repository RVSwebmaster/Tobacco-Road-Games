import { handleCreatorPlateboardAdvertisingRequest } from "../../_lib/creator-plateboard-advertising.mjs";

export function onRequest(context) {
  return handleCreatorPlateboardAdvertisingRequest(context.request, context.env);
}
