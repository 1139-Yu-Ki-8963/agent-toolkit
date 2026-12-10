// サービスどうしで、接続の値を受け渡す。値はランナーのプロセスのメモリにだけ置き、ファイルに書かない。
import type { Conn } from './app-data.ts';

export const shared: { conn?: Conn } = {};
