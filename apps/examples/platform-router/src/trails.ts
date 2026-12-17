export interface Trail {
  id: string;
  name: string;
  km: number;
  about: string;
}

export interface Review {
  trail: string;
  by: string;
  text: string;
}

export const trails: Trail[] = [
  { id: '1', name: 'Larch Saddle', km: 12, about: 'Through the larches, and over the saddle.' },
  { id: '2', name: 'Mill Valley Loop', km: 7, about: 'Along the stream, past three old mills.' },
  { id: '3', name: 'North Ridge', km: 18, about: 'A long day with a view on both sides.' },
];

export const reviews: Review[] = [
  { trail: '1', by: 'Ada', text: 'Go in October, when the trees are yellow.' },
  { trail: '1', by: 'Tom', text: 'Steep at the end.' },
  { trail: '3', by: 'Ada', text: 'Take more water than you think.' },
];
