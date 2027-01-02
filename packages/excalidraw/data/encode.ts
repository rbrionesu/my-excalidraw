import { deflate, inflate } from "pako";

import { MIME_TYPES, EXPORT_DATA_TYPES } from "@excalidraw/common";

import {
  base64ToString,
  byteStringToArrayBuffer,
  byteStringToString,
  stringToBase64,
  toByteString,
} from "./base64";

export {
  base64ToArrayBuffer,
  base64ToString,
  base64urlToString,
  stringToBase64,
  toByteString,
} from "./base64";

type EncodedData = {
  encoded: string;
  encoding: "bstring";
  compressed: boolean;
  version?: string;
};

export const encode = ({
  text,
  compress,
}: {
  text: string;
  compress?: boolean;
}): EncodedData => {
  let deflated!: string;
  if (compress !== false) {
    try {
      deflated = toByteString(deflate(text));
    } catch (error: any) {
      console.error("encode: cannot deflate", error);
    }
  }
  return {
    version: "1",
    encoding: "bstring",
    compressed: !!deflated,
    encoded: deflated || toByteString(text),
  };
};

export const decode = (data: EncodedData): string => {
  let decoded: string;

  switch (data.encoding) {
    case "bstring":
      decoded = data.compressed
        ? data.encoded
        : byteStringToString(data.encoded);
      break;
    default:
      throw new Error(`decode: unknown encoding "${data.encoding}"`);
  }

  if (data.compressed) {
    return inflate(new Uint8Array(byteStringToArrayBuffer(decoded)), {
      to: "string",
    });
  }

  return decoded;
};

const SVG_PAYLOAD_START = "<!-- payload-start -->";
const SVG_PAYLOAD_END = "<!-- payload-end -->";

const getSvgBase64Payload = (svg: string): string | null => {
  const startIndex = svg.indexOf(SVG_PAYLOAD_START);
  if (startIndex === -1) {
    return null;
  }
  const payloadStartIndex = startIndex + SVG_PAYLOAD_START.length;
  const endIndex = svg.indexOf(SVG_PAYLOAD_END, payloadStartIndex);
  if (endIndex === -1) {
    return null;
  }
  return svg.slice(payloadStartIndex, endIndex).trim() || null;
};

export const encodeSvgBase64Payload = ({
  payload,
  metadataElement,
}: {
  payload: string;
  metadataElement: SVGMetadataElement;
}) => {
  const base64 = stringToBase64(
    JSON.stringify(encode({ text: payload })),
    true,
  );

  const ownerDocument = metadataElement.ownerDocument;

  metadataElement.appendChild(
    ownerDocument.createComment(` payload-type:${MIME_TYPES.excalidraw} `),
  );
  metadataElement.appendChild(
    ownerDocument.createComment(" payload-version:2 "),
  );
  metadataElement.appendChild(ownerDocument.createComment(" payload-start "));
  metadataElement.appendChild(ownerDocument.createTextNode(base64));
  metadataElement.appendChild(ownerDocument.createComment(" payload-end "));
};

export const decodeSvgBase64Payload = ({ svg }: { svg: string }) => {
  if (svg.includes(`payload-type:${MIME_TYPES.excalidraw}`)) {
    const payload = getSvgBase64Payload(svg);
    if (!payload) {
      throw new Error("INVALID");
    }
    const versionMatch = svg.match(/<!-- payload-version:(\d+) -->/);
    const version = versionMatch?.[1] || "1";
    const isByteString = version !== "1";

    try {
      const json = base64ToString(payload, isByteString);
      const encodedData = JSON.parse(json);
      if (!("encoded" in encodedData)) {
        if (
          "type" in encodedData &&
          encodedData.type === EXPORT_DATA_TYPES.excalidraw
        ) {
          return json;
        }
        throw new Error("FAILED");
      }
      return decode(encodedData);
    } catch (error: any) {
      console.error(error);
      throw new Error("FAILED");
    }
  }
  throw new Error("INVALID");
};
