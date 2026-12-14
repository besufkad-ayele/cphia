export default class QRCode {
  constructor(version: number, level: number);
  addData(data: string): void;
  make(): void;
  modules: boolean[][];
}
