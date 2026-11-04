// Appearance-based labels, not registered cultivar names or stock promises.
const entries = [
  ['soft-pink-single', 'IMG-20250223-WA0045.jpg', 'Soft Pink Single', 'A pale pink five-petal Adenium flower with a deep rose centre.', 'Pink blooms', '50% 45%', 1.04, 'AH-01'],
  ['golden-cream-double', 'IMG_20241108_104726982_HDR.jpg', 'Golden Cream Double', 'Soft yellow, layered petals with a warm cream finish.', 'Cream blooms', '50% 43%', 1, 'AH-03'],
  ['raspberry-stripe', 'IMG_20241108_104749798_HDR.jpg', 'Raspberry Stripe', 'A layered white bloom with raspberry streaks and fine veining.', 'Striped blooms', '58% 37%', 1, 'AH-04'],
  ['orchid-pink-single', 'IMG_20241108_104821272_HDR.jpg', 'Orchid Pink Single', 'An open pink bloom with a bright centre on its nursery-grown stem.', 'Pink blooms', '50% 49%', 1, 'AH-05'],
  ['cream-rose-ruffle', 'IMG_20241122_192735_880.jpg', 'Cream & Rose Ruffle', 'Cream ruffled petals brushed with pink around the edges.', 'Ruffled blooms', '50% 48%', 1, 'AH-06'],
  ['scarlet-velvet', 'IMG_20241122_192735_945.jpg', 'Scarlet Velvet', 'A vivid red flower with dark edging and a deep, shaded throat.', 'Red blooms', '53% 50%', 1, 'AH-07'],
  ['burgundy-double', 'IMG_20241201_094645_011.webp', 'Burgundy Double', 'Rich burgundy petals layered around a dark flower centre.', 'Dark blooms', '54% 41%', 1.04, 'AH-08'],
  ['peach-blush-double', 'IMG_20250315_080149971_HDR.jpg', 'Peach Blush Double', 'Layered cream and peach petals edged with a delicate blush of pink.', 'Cream blooms', '45% 45%', 1.02, 'AH-10'],
  ['blush-pink-single', 'IMG_20250406_175343659_HDR.jpg', 'Blush Pink Single', 'A soft pink flower with a darker centre, growing among our nursery pots.', 'Pink blooms', '50% 43%', 1.02, 'AH-11'],
  ['lemon-blush', 'IMG_20250810_091329658_HDR.jpg', 'Lemon Blush', 'Pale lemon petals with soft pink edges in natural daylight.', 'Cream blooms', '48% 49%', 1, 'AH-13'],
  ['white-rose-picotee', 'IMG_20250815_151122817_HDR.jpg', 'White & Rose Picotee', 'Ruffled white petals traced with a rose-coloured outline.', 'Bicolour blooms', '52% 46%', 1.02, 'AH-14'],
  ['pink-star', 'IMG_20250823_113130772_HDR.jpg', 'Pink Star', 'A star-shaped pale pink flower with a vivid central marking.', 'Pink blooms', '52% 46%', 1.02, 'AH-15'],
  ['burgundy-white-splash', 'IMG_20250823_113151885_HDR.jpg', 'Burgundy & White Splash', 'A layered bloom with bold burgundy and white markings.', 'Patterned blooms', '53% 45%', 1.02, 'AH-16'],
  ['velvet-wine', 'IMG_20250823_113227683_HDR.jpg', 'Velvet Wine', 'Dark wine-red petals curling around a shadowed centre.', 'Dark blooms', '50% 47%', 1.03, 'AH-17'],
  ['crimson-rose-double', 'IMG_20250823_113537111_HDR.jpg', 'Crimson Rose Double', 'A deep crimson, rose-like double flower on its living stem.', 'Red blooms', '53% 47%', 1.02, 'AH-18'],
  ['midnight-red', 'IMG_20250824_091029225_HDR.jpg', 'Midnight Red', 'A dark red flower with a vivid red centre against the outdoor nursery.', 'Dark blooms', '54% 44%', 1.04, 'AH-19'],
  ['ruby-single', 'IMG_20251021_115119140_HDR.jpg', 'Ruby Single', 'A rich red single bloom photographed among the nursery plants.', 'Red blooms', '51% 46%', 1.02, 'AH-20'],
  ['arabicum-broad-caudex', 'Arrabicum/IMG_20251021_114130626_HDR.jpg', 'Broad Caudex Arabicum', 'A broad, low Adenium caudex with branching stems and pink flowers in a round nursery pot.', 'Arabicum forms', '50% 54%', 1, 'AH-21'],
  ['arabicum-upright-branches', 'Arrabicum/IMG_20251021_114335786_HDR.jpg', 'Upright Branching Arabicum', 'An Adenium with upright leafy branches growing from a rounded caudex in a green pot.', 'Arabicum forms', '50% 52%', 1, 'AH-22'],
  ['arabicum-fine-branches', 'Arrabicum/IMG_20251021_114543417.jpg', 'Fine-branched Arabicum', 'An intricate network of fine branches above a substantial caudex in a shallow round pot.', 'Arabicum forms', '50% 56%', 1, 'AH-23'],
  ['arabicum-root-flare', 'Arrabicum/IMG_20251021_115244417_HDR.jpg', 'Root-flare Arabicum', 'A nursery-grown Adenium with exposed root flare and a spreading crown of branches.', 'Arabicum forms', '50% 57%', 1, 'AH-24'],
  ['arabicum-bottle-form', 'Arrabicum/IMG_20251021_115433743_HDR.jpg', 'Bottle-form Arabicum', 'A tall bottle-shaped Adenium caudex with branching stems and a small cluster of pink flowers.', 'Arabicum forms', '50% 56%', 1, 'AH-25'],
  ['arabicum-pink-blooms', 'Arrabicum/IMG_20251220_084321418_HDR.jpg', 'Pink-blooming Arabicum', 'Pink flowers and fresh buds above a wide sculptural Adenium caudex in natural daylight.', 'Arabicum forms', '50% 60%', 1, 'AH-26'],
]

export const nurseryPhotos = entries.map(([id, original, name, alt, group, position, brightness, reference]) => ({
  id, original, name, alt, group, position, brightness,
  reference,
  wholePlant: original.startsWith('Arrabicum/'),
  src: `/images/nursery/${id}-1440.webp`,
  srcSet: [480, 960, 1440].map(width => `/images/nursery/${id}-${width}.webp ${width}w`).join(', '),
}))

export const nurseryPhotoById = Object.fromEntries(nurseryPhotos.map(photo => [photo.id, photo]))

export function photoEnquiryUrl(photo) {
  const message = `Hello Adenium Heaven! I would like to enquire about ${photo.name} (photo ${photo.reference}). Please share the current availability, variety name and price.`
  return `https://wa.me/917775077637?text=${encodeURIComponent(message)}`
}
