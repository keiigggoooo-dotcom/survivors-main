# WebP encoder

Only the guild emblem editor loads the non-SIMD encoder from [@jsquash/webp 1.5.0](https://www.npmjs.com/package/@jsquash/webp/v/1.5.0). The original package is Apache-2.0 licensed. The bundled libwebp library is distributed under its BSD license. See LICENSE.txt and libwebp.LICENSE.txt in this directory.

To reproduce these assets, unpack `npm pack @jsquash/webp@1.5.0 --ignore-scripts`, then copy `package/codec/enc/webp_enc.{js,wasm}` and `package/meta.js`. The npm tarball integrity is `sha512-KggLoj2MnRSfIqTeKe1EmbljTX2vuV7mh79k89PCL1pyqiDULcPM1L47twxXt0hkb68F70bXiL31MxsuoZtKFw==`.
