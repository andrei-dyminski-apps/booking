import { createHash } from "node:crypto";
import { listingEntries, type ListingKey } from "./listings";

/**
 * The pictures of the demo's listings, as Wikimedia Commons names its files, the cover
 * first. All of them are CC0; who took each is in `docs/photo-credits.md`. They are not in
 * the repository: `photos:seed` downloads them.
 */
const PICTURES: Record<ListingKey, readonly string[]> = {
  harbourLoft: [
    "Simon Rae 2017-05-09 (Unsplash).jpg",
    "Kitchen drawer (Unsplash).jpg",
    "Kelly Sikkema 2016-03-09 (Unsplash).jpg",
    "Drew Taylor 2017 (Unsplash).jpg",
  ],
  pinesCottage: [
    "WEB AGENCY 2015 (Unsplash).jpg",
    "Cozy Den (Unsplash).jpg",
    "Amanda Kerr 2015-10-21 (Unsplash).jpg",
  ],
  marketStudio: [
    "Workspace organization (Unsplash).jpg",
    "When Life Gives You Lemons (Unsplash).jpg",
    "Books on a window ledge (Unsplash).jpg",
  ],
  farmhouse: [
    "Rawpixel.com 2017-04-27 (Unsplash FWOGqSKq Cs).jpg",
    "Enamel cups on a table (Unsplash).jpg",
    "Basket of Vegetables (Unsplash).jpg",
  ],
  canalAttic: [
    "Bekah Russom 2017-04-02 (Unsplash).jpg",
    "Klaas 2016 (Unsplash).jpg",
    "Leather bound books (Unsplash).jpg",
  ],
  riversideHouse: [
    "Sonja Guina 2014 (Unsplash).jpg",
    "String of light bulbs (Unsplash).jpg",
    "Pitcher of tea (Unsplash).jpg",
  ],
  vineyardCottage: [
    "Dinner at a bistro (Unsplash).jpg",
    "Torvehallerne, Copenhagen, Denmark (Unsplash Eo9ZNtEUH Y).jpg",
    "Jez Timms 2016-01-07 (Unsplash).jpg",
  ],
  treeLineCabin: [
    "Adventure in an empty hotel (Unsplash).jpg",
    "Messy bed and closed blinds (Unsplash).jpg",
    "California, United States (Unsplash wBiEDfPshd8).jpg",
  ],
  alfamaCourtyard: [
    "Bryggen, Bergen, Norway (Unsplash).jpg",
    "Alisa Anton 2016-09-22 (Unsplash pVfvdZZ2pnc).jpg",
    "Hot & Cold (Unsplash).jpg",
    "Potted Succulents (Unsplash).jpg",
  ],
  arroiosStudio: [
    "Bench Accounting 2015-12-04 (Unsplash).jpg",
    "Milada Vigerova 2016 (Unsplash).jpg",
    "Yellow-tulip-bouquet-stems (Unsplash).jpg",
  ],
  belemHouse: [
    "A visit to Sun Studios (Unsplash).jpg",
    "西爾維亞 2015 (Unsplash).jpg",
    "Summer Fete (Unsplash).jpg",
  ],
  gracaTerrace: [
    "Deck chairs in the mountains (Unsplash).jpg",
    "Chuttersnap 2016-10-17 (Unsplash).jpg",
    "Lucas Alexander 2015-04-26 (Unsplash).jpg",
  ],
  vinohradyFlat: [
    "Bookshelf (Unsplash).jpg",
    "Nashad Abdu 2014 (Unsplash).jpg",
    "Clarisse Meyer 2016-11-14 (Unsplash).jpg",
  ],
  karlinLoft: [
    "Budapest Apartment (Unsplash).jpg",
    "Raul Petri 2016-12-07 (Unsplash).jpg",
    "Macro black bike rack (Unsplash).jpg",
  ],
  pragaWorkshop: [
    "Take a seat (Unsplash).jpg",
    "Jay Wennington 2014-10-28 (Unsplash OLIcAFggdZE).jpg",
    "Carpenter and wheelwright from Borre (Unsplash).jpg",
  ],
  powisleApartment: [
    "At Home (Unsplash).jpg",
    "Overgrown Houseplant (Unsplash).jpg",
    "Fancy Crave 2016 (Unsplash).jpg",
  ],
  mokotowRoom: [
    "Ali Inay 2015-02-25 (Unsplash).jpg",
    "Tabel day (Unsplash).jpg",
    "Dan Watson 2014 (Unsplash).jpg",
  ],
  oldTownWarsaw: [
    "Quiet meeting room (Unsplash).jpg",
    "Kuala Lumpur, Malaysia (Unsplash InZX3OsBHEs).jpg",
    "Dinnerware setup (Unsplash).jpg",
  ],
  cihangirFlat: [
    "Communal Coworking interior (Unsplash).jpg",
    "Suhyeon Choi 2017-01-19 (Unsplash).jpg",
    "Jordan Whitt 2016-07-01 (Unsplash).jpg",
  ],
  waterfrontFlat: [
    "Grovemade 2017-04-13 (Unsplash vfIx29EsLHA).jpg",
    "Nidia Dias 2016 (Unsplash).jpg",
    "IRENE COCO 2016 (Unsplash).jpg",
  ],
  sariyerSuite: [
    "Annie Spratt 2017-02-28 (Unsplash gJdxZeov7lk).jpg",
    "Flat lampshade (Unsplash).jpg",
    "Copper tea kettles (Unsplash).jpg",
  ],
  balatTownhouse: [
    "We found Spring this Winter (Unsplash NbkPpnY8uWE).jpg",
    "Vintage medicine cabinet (Unsplash).jpg",
    "Trang Nguyen 2015-10-08 (Unsplash drke6MEs8Gg).jpg",
    "Grandmama's Café, Mumbai, India (Unsplash).jpg",
  ],
  sisliFlat: [
    "Living room (Unsplash).jpg",
    "Wooden table and chairs (Unsplash).jpg",
    "Freddie marriage 2016-05-15 (Unsplash UcfKYTan-LU).jpg",
  ],
  besiktasFlat: [
    "Flowers in a glass vase (Unsplash).jpg",
    "Adrian Korte 2016 (Unsplash).jpg",
    "Plants on wooden shelf (Unsplash).jpg",
  ],
  bergenHouse: [
    "Annie Spratt 2016-05-06 (Unsplash).jpg",
    "Jez Timms 2016-12-14 (Unsplash).jpg",
    "Jars by the window (Unsplash).jpg",
  ],
  courtyardHouse: [
    "Flower 3 (Unsplash).jpg",
    "Freddie marriage 2016-07-29 (Unsplash).jpg",
    "Tony Lam Hoang 2017 (Unsplash).jpg",
  ],
  oldGuesthouse: [
    "1022 SW Stark St, Portland, United States (Unsplash).jpg",
    "Runnyrem 2017-05-21 (Unsplash).jpg",
    "Berlin, Germany (Unsplash PpwqEpJ9UaQ).jpg",
  ],
  barcelonaBalcony: [
    "Balcony in Kyiv (Unsplash).jpg",
    "Warsaw sunrise (Unsplash).jpg",
    "Flowers - 2 (Unsplash).jpg",
  ],
  hamburgLoft: [
    "Breather Montreal interior (Unsplash).jpg",
    "Glowing bulbs (Unsplash).jpg",
    "Zagreb, Croatia (Unsplash TVgcpjm7jxc).jpg",
  ],
  vilniusStudio: [
    "Chairs in the Corner (Unsplash).jpg",
    "New York, United States (Unsplash bngKirnA1EE).jpg",
    "Stockholm, Sweden (Unsplash h -VPnLM HE).jpg",
  ],
  milanFlat: [
    "26 Broadway, New York, United States (Unsplash).jpg",
    "Roses (Unsplash PwWkzeJeJZE).jpg",
    "Making an Omelet (Unsplash).jpg",
  ],
  bratislavaRoom: [
    "Table in workroom (Unsplash).jpg",
    "Jessica Ruscello 2017 (Unsplash).jpg",
    "Annie Spratt 2016-02-14 (Unsplash).jpg",
  ],
  helsinkiFlat: [
    "Warsaw Sunrise (Unsplash).jpg",
    "Karton (Unsplash).jpg",
    "John Salzarulo 2015-11-09 (Unsplash).jpg",
  ],
  sarajevoHouse: [
    "Modern wooden house interior (Unsplash).jpg",
    "Salt and peppers mix in wooden spoons (Unsplash).jpg",
    "Meg Nielson 2016 (Unsplash).jpg",
  ],
  marseilleFlat: [
    "PICSELI 2015-04-04 (Unsplash iNmouRApXYM).jpg",
    "Inside out (Unsplash).jpg",
    "Glass terrarium and succulent (Unsplash).jpg",
  ],
  tallinnAttic: [
    "Leather couch cream pillows (Unsplash).jpg",
    "Wicker plant and big window (Unsplash).jpg",
    "Light bulb in a wire cage (Unsplash).jpg",
  ],
  romeApartment: [
    "Thomas Hafeneth 2017-05-04 (Unsplash).jpg",
    "Caroline Attwood 2017-03-17 (Unsplash XktEKmetbzc).jpg",
    "Orange rose bouquet (Unsplash).jpg",
  ],
  ljubljanaFlat: [
    "15A Hanover St interior (Unsplash).jpg",
    "Studio shoot with flowers (Unsplash).jpg",
    "Tim Gouw 2016-06-14 (Unsplash).jpg",
  ],
  lvivApartment: [
    "Furniture and chairs (Unsplash).jpg",
    "Tea(byCarliJeen).jpg",
    "Windows Curtains Tbilisi (Unsplash).jpg",
  ],
  parisCanalFlat: [
    "Bookshelf and blue couch (Unsplash).jpg",
    "Annie Spratt 2016-07-14 (Unsplash).jpg",
    "John-Mark Kuznietsov 2015 (Unsplash).jpg",
  ],
  sofiaApartment: [
    "Casual Meeting Room (Unsplash).jpg",
    "Minimal red flower basket (Unsplash).jpg",
    "Salt and pepper on table (Unsplash).jpg",
  ],
  brusselsTownhouse: [
    "Leather chairs in meeting room (Unsplash).jpg",
    "Spiral staircase (Unsplash).jpg",
    "A Kiss of Pink (Unsplash).jpg",
  ],
  aarhusFlat: [
    "Bed + Snake Plant (Unsplash).jpg",
    "Floor lamp near a wall (Unsplash).jpg",
    "Jeff Sheldon 2014 (Unsplash).jpg",
  ],
  splitStoneFlat: [
    "Kari Shea 2016-06-06 (Unsplash).jpg",
    "James Garcia 2016 (Unsplash).jpg",
    "Glassware on stairs (Unsplash).jpg",
  ],
  krakowStudio: [
    "Round table in a bright room (Unsplash).jpg",
    "Chinh Le Duc 2017-05-18 (Unsplash).jpg",
    "Milada Vigerova 2016-03-31 (Unsplash).jpg",
  ],
  zurichLoft: [
    "1611 Telegraph Ave, Oakland, United States (Unsplash).jpg",
    "Winter Workspace 2 (Unsplash).jpg",
    "Christian Gustafson 2017 (Unsplash).jpg",
  ],
  athensTerrace: [
    "Afternoon light (Unsplash).jpg",
    "Green House Plant (Unsplash).jpg",
    "Jessica Ruscello 2016 (Unsplash).jpg",
  ],
  rigaFlat: [
    "Liliane Limpens 2015 (Unsplash).jpg",
    "Duffel bag on the floor next to a chair (9XiN0r2NWSM).jpg",
    "Alisa Anton 2016-06-20 (Unsplash).jpg",
  ],
  bucharestFlat: [
    "Gina Zee 2016 (Unsplash).jpg",
    "Window frame shadow on a curtain (Unsplash).jpg",
    "Blue typewriter and doll (Unsplash).jpg",
  ],
  berlinWorkshop: [
    "Furnitures in the sunlight (Unsplash).jpg",
    "Matt Briney 2017 (Unsplash).jpg",
    "Workbench and tools (Unsplash).jpg",
  ],
  tiranaFlat: [
    "Angelo Pantazis 2017 (Unsplash).jpg",
    "Colorful House Plants (Unsplash).jpg",
    "Prague, Czech Republic (Unsplash KX476JMkya0).jpg",
  ],
  portoStudio: [
    "Joey Sforza 2015 (Unsplash).jpg",
    "Pen in a white cup (Unsplash).jpg",
    "Flower Vase (Unsplash).jpg",
  ],
  petersburgFlat: [
    "Books in stack with lamps (Unsplash).jpg",
    "Vintage lamp and books (Unsplash).jpg",
    "Álvaro Serrano 2016 (Unsplash).jpg",
  ],
  madridApartment: [
    "Wood table in front of white wall (Unsplash).jpg",
    "Roman Kraft 2016 (Unsplash).jpg",
    "Bucharest mug (Unsplash).jpg",
  ],
  chisinauHouse: [
    "Lawn chairs (Unsplash).jpg",
    "Terracotta Pots (Unsplash).jpg",
    "Roman Kraft 2016-10-12 (Unsplash).jpg",
  ],
  ouluHouse: [
    "Chairs in a meeting room (Unsplash).jpg",
    "Annie Spratt 2016-06-15 (Unsplash c9fInHrIOKk).jpg",
    "Matt Evan 2017 (Unsplash).jpg",
  ],
  budapestFlat: [
    "Michael Browning 2017 (Unsplash).jpg",
    "Vintage black typewriter (Unsplash).jpg",
    "Alisa Anton 2016-04-18 (Unsplash).jpg",
  ],
  stockholmFlat: [
    "Alisa Anton 2016-12-30 (Unsplash).jpg",
    "Pancakes (Unsplash CKipn7XSyEU).jpg",
    "White tulip bouquet.jpg",
  ],
  belgradeLoft: [
    "Taipei (Unsplash Lkon9oS2lJo).jpg",
    "Red typewriter on black (Unsplash).jpg",
    "Tim Gouw 2017-02-06 (Unsplash).jpg",
  ],
  viennaApartment: [
    "Hotel bedroom windows (Unsplash).jpg",
    "Wine glasses (Unsplash).jpg",
    "Pleasant Grove, United States (Unsplash CzdrRlfRhok).jpg",
  ],
  kyivFlat: [
    "Blue white kitchen interior (Unsplash).jpg",
    "Table at the florist's (Unsplash).jpg",
    "Steffen Trommer 2017 (Unsplash).jpg",
  ],
};

export type PhotoSource = {
  /** What the picture is called in the bucket: another file is another name. */
  name: string;
  listing: ListingKey;
  url: string;
};

/** Wider than the widest variant, and one of the few widths Commons makes copies in. */
const DOWNLOAD_WIDTH = 1920;

export const photoSources: PhotoSource[] = listingEntries.flatMap(([key]) => {
  const listing = key as ListingKey;

  return PICTURES[listing].map((file) => ({
    name: createHash("sha256").update(file).digest("hex").slice(0, 16),
    listing,
    url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${String(DOWNLOAD_WIDTH)}`,
  }));
});
