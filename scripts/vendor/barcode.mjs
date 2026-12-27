// Source of web/vendor/barcode.mjs, the only third-party code sent to browsers.
// Safari has no built-in barcode reader. Rebuild with `npm run vendor`.
import BinaryBitmap from "@zxing/library/esm/core/BinaryBitmap.js";
import DecodeHintType from "@zxing/library/esm/core/DecodeHintType.js";
import RGBLuminanceSource from "@zxing/library/esm/core/RGBLuminanceSource.js";
import GlobalHistogramBinarizer from "@zxing/library/esm/core/common/GlobalHistogramBinarizer.js";
import HybridBinarizer from "@zxing/library/esm/core/common/HybridBinarizer.js";
import EAN13Reader from "@zxing/library/esm/core/oned/EAN13Reader.js";
import EAN8Reader from "@zxing/library/esm/core/oned/EAN8Reader.js";

const readers = [new EAN13Reader(), new EAN8Reader()];
const binarizers = [GlobalHistogramBinarizer, HybridBinarizer];

// Returns the digits of an EAN-13, UPC-A or EAN-8 barcode in a greyscale image, or null.
export function readBarcode(luminance, width, height, thorough = false) {
  const hints = new Map(thorough ? [[DecodeHintType.TRY_HARDER, true]] : []);
  const source = new RGBLuminanceSource(luminance, width, height);
  for (const Binarizer of thorough ? binarizers : binarizers.slice(0, 1))
    for (const reader of readers)
      try {
        return reader
          .decode(new BinaryBitmap(new Binarizer(source)), hints)
          .getText();
      } catch {
        // Nothing readable with this combination.
      }
  return null;
}
