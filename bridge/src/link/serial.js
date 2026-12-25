// Finds the S3 by its USB IDs and opens it without resetting it. With hupcl and rtscts off, Windows keeps
// DTR and RTS low; on the ESP32-S3's USB-Serial-JTAG a raised RTS holds the chip in reset.
import { pick } from '../i18n.js';

// Loaded when a cable is looked for and not before: the demo and the commands need nothing that is installed.
let loaded = null;
async function serialPort() {
  loaded ??= import('serialport').catch((err) => {
    loaded = null;
    if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err;
    throw new Error(pick('还差一步安装。在 walkie 的文件夹里运行：npm --prefix bridge install', 'One step of the installation is missing. In the folder of walkie, run: npm --prefix bridge install'));
  });
  return (await loaded).SerialPort;
}
export const needSerial = async () => void (await serialPort());

export const S3_USB = Object.freeze({ vendorId: '303a', productId: '1001' });

export async function findS3Port() {
  const ports = await (await serialPort()).list();
  const hit = ports.find(
    (p) => p.vendorId?.toLowerCase() === S3_USB.vendorId && p.productId?.toLowerCase() === S3_USB.productId,
  );
  return hit ? hit.path : null;
}

export async function openS3Port(path) {
  const SerialPort = await serialPort();
  return new Promise((resolve, reject) => {
    const port = new SerialPort({ path, baudRate: 115200, hupcl: false, rtscts: false, autoOpen: false });
    port.open((err) => (err ? reject(err) : resolve(port)));
  });
}
