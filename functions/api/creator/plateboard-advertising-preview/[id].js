import { handleCreatorPlateboardAdvertisingPreviewRequest } from "../../../_lib/creator-plateboard-advertising.mjs";

export function onRequest(context) {
  return handleCreatorPlateboardAdvertisingPreviewRequest(context.request, context.env, { adId: context.params.id });
}
