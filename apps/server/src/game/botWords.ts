import type { Letter } from '@qwg/shared';

/**
 * Words the computer player answers with, by letter. They are game content
 * (Spanish, family friendly) and only need to start with the right letter;
 * a bit of silliness is the point.
 */
export const BOT_WORDS: Record<Letter, readonly string[]> = {
  A: ['Aguacate', 'Abuelita', 'Ardilla', 'Araña', 'Alcachofa', 'Atole'],
  B: ['Burbuja', 'Bigote', 'Bostezo', 'Banana', 'Brócoli', 'Babosa'],
  C: ['Calcetín', 'Cachete', 'Chancla', 'Cosquillas', 'Churro', 'Cacahuate'],
  D: ['Dinosaurio', 'Dona', 'Despeinado', 'Dragón', 'Dedo', 'Dormilón'],
  E: ['Elefante', 'Estornudo', 'Elote', 'Enchilada', 'Escoba', 'Espagueti'],
  F: ['Flamenco', 'Fideo', 'Fantasma', 'Frijol', 'Foca', 'Fiesta'],
  G: ['Gelatina', 'Gallina', 'Garrapata', 'Guacamole', 'Gusano', 'Grillo'],
  H: ['Hipopótamo', 'Hamburguesa', 'Hipo', 'Huevo', 'Hormiga', 'Helado'],
  I: ['Iguana', 'Imán', 'Iglú', 'Invisible', 'Isla', 'Iguanodonte'],
  J: ['Jirafa', 'Jabón', 'Jalapeño', 'Jamón', 'Juguete', 'Jitomate'],
  K: ['Koala', 'Kiwi', 'Karate', 'Kétchup', 'Kayak', 'Kilo'],
  L: ['Llama', 'Lagartija', 'Lechuga', 'Lombriz', 'Limón', 'Lagaña'],
  M: ['Mapache', 'Mocos', 'Mango', 'Murciélago', 'Moño', 'Malteada'],
  N: ['Nopal', 'Nariz', 'Nube', 'Nachos', 'Ninja', 'Nutria'],
  Ñ: ['Ñoño', 'Ñandú', 'Ñu', 'Ñame', 'Ñoquis', 'Ñapa'],
  O: ['Ornitorrinco', 'Oso', 'Ombligo', 'Oreja', 'Oruga', 'Ostión'],
  P: ['Pingüino', 'Pantufla', 'Pepinillo', 'Pozole', 'Pulpo', 'Panza'],
  Q: ['Quesadilla', 'Queso', 'Quetzal', 'Quijada', 'Quimera', 'Quinceañera'],
  R: ['Rinoceronte', 'Ronquido', 'Rábano', 'Robot', 'Rana', 'Rosca'],
  S: ['Salchicha', 'Sapo', 'Sombrero', 'Sandía', 'Siesta', 'Sushi'],
  T: ['Tlacuache', 'Taco', 'Tortuga', 'Tamal', 'Trompeta', 'Tobogán'],
  U: ['Unicornio', 'Uña', 'Uva', 'Ukelele', 'Urraca', 'Unicel'],
  V: ['Vaca', 'Volcán', 'Vampiro', 'Violín', 'Vela', 'Verdura'],
  W: ['Waffle', 'Wombat', 'Wasabi', 'Wifi', 'Walkman', 'Western'],
  X: ['Xilófono', 'Xoloitzcuintle', 'Xochimilco', 'Xoconostle', 'Xenón', 'Xerox'],
  Y: ['Yogur', 'Yoyo', 'Yeti', 'Yema', 'Yuca', 'Yegua'],
  Z: ['Zapato', 'Zorrillo', 'Zanahoria', 'Zancudo', 'Zombi', 'Zapote'],
};

/** A random word starting with `letter`. */
export function botWord(letter: Letter, random: () => number = Math.random): string {
  const words = BOT_WORDS[letter];
  const index = Math.min(Math.floor(random() * words.length), words.length - 1);
  return words[index] ?? letter;
}
