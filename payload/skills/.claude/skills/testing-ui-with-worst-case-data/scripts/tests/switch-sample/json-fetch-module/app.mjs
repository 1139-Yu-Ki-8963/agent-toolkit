import { show } from './show.mjs';

const res = await fetch('./cards.json');
show(await res.json());
