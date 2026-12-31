export type SelectedWork = {
  contentAddress: string;
  savePrefix: string;
  collectionPrefix: string;
};

export function selectWork(query: string, defaultName: string): SelectedWork | { reason: string } {
  const options = new URLSearchParams(query);
  const name = options.get('content') ?? defaultName;
  if (!/^[a-z0-9-]+$/.test(name)) return { reason: '作品名稱只能使用小寫英文、數字和連字號' };
  const area = options.has('trial') ? 'tbs-trial' : 'tbs';
  return {
    contentAddress: `./content/${name}`,
    savePrefix: `${area}-save:`,
    collectionPrefix: `${area}-collection:`,
  };
}
