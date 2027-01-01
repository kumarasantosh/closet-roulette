import avatarAsset from '../../../assets/stills/avatar.webp';
import cameraAsset from '../../../assets/stills/camera.webp';
import closetAsset from '../../../assets/stills/closet.webp';
import homeAsset from '../../../assets/stills/home.webp';
import profileAsset from '../../../assets/stills/profile.webp';
import recapAsset from '../../../assets/stills/recap.webp';
import searchAsset from '../../../assets/stills/search.webp';
import streakAsset from '../../../assets/stills/streak.webp';
import tasteAsset from '../../../assets/stills/taste.webp';
import blackTeeAsset from '../../../assets/reference/blackTee.webp';
import blazerAsset from '../../../assets/reference/blazer.webp';
import blueJeansAsset from '../../../assets/reference/blueJeans.webp';
import bomberAsset from '../../../assets/reference/bomber.webp';
import bootsAsset from '../../../assets/reference/boots.webp';
import chinosAsset from '../../../assets/reference/chinos.webp';
import coatAsset from '../../../assets/reference/coat.webp';
import crewneckAsset from '../../../assets/reference/crewneck.webp';
import denimAsset from '../../../assets/reference/denim.webp';
import dressAsset from '../../../assets/reference/dress.webp';
import flannelAsset from '../../../assets/reference/flannel.webp';
import graphicAsset from '../../../assets/reference/graphic.webp';
import greyteeAsset from '../../../assets/reference/greytee.webp';
import hoodieAsset from '../../../assets/reference/hoodie.webp';
import introAsset from '../../../assets/reference/intro.webp';
import jeansAsset from '../../../assets/reference/jeans.webp';
import kurtaAsset from '../../../assets/reference/kurta.webp';
import leatherAsset from '../../../assets/reference/leather.webp';
import loafersAsset from '../../../assets/reference/loafers.webp';
import oxfordAsset from '../../../assets/reference/oxford.webp';
import runnersAsset from '../../../assets/reference/runners.webp';
import sandalsAsset from '../../../assets/reference/sandals.webp';
import scarfAsset from '../../../assets/reference/scarf.webp';
import shirtAsset from '../../../assets/reference/shirt.webp';
import shortsAsset from '../../../assets/reference/shorts.webp';
import skirtAsset from '../../../assets/reference/skirt.webp';
import sneakersAsset from '../../../assets/reference/sneakers.webp';
import stripeShirtAsset from '../../../assets/reference/stripeShirt.webp';
import stripeTeeAsset from '../../../assets/reference/stripeTee.webp';
import sunglassesAsset from '../../../assets/reference/sunglasses.webp';
import sweatshirtAsset from '../../../assets/reference/sweatshirt.webp';
import teeAsset from '../../../assets/reference/tee.webp';
import trousersAsset from '../../../assets/reference/trousers.webp';
import whiteSneakersAsset from '../../../assets/reference/whiteSneakers.webp';

// Colour system. Warm neutrals carry the screens, marigold is the one hero
// accent, and three signal colours each have a single job: flame for streaks,
// mint for a good match, iris for progress. Text colours pass WCAG AA on the
// surface they are named for.
export const Y = {
  // Shared mobile layout
  gutter: 16, sectionGap: 12, cardRadius: 20, controlSize: 48,
  // Brand
  yellow: '#FFC42E', sunSoft: '#FFF0C2',
  ink: '#17130E', inkSoft: '#262019', inkLine: '#3A332A',
  // Surfaces, lightest first
  white: '#FFFDF9', surface: '#F5F0E6', tile: '#ECE5D8', line: '#E5DDCD',
  // Boundary of a text field: 3:1 on light surfaces
  outline: '#8F8778',
  // Secondary text: `grey` on light surfaces, `greyOnInk` on ink
  grey: '#686154', greyOnInk: '#C3BCAF',
  // Signals
  flame: '#FF5A36', flameDeep: '#C93A17', flameSoft: '#FFE4DB',
  mint: '#0E7C56', mintBright: '#3DD6A0', mintSoft: '#DDF3E8',
  iris: '#5B4DE0', irisSoft: '#E8E5FF',
  danger: '#C0392B',
  // Type
  font: 'Jost_400Regular', light: 'Jost_300Light', medium: 'Jost_500Medium',
  serif: 'InstrumentSerif_400Regular', serifItalic: 'InstrumentSerif_400Regular_Italic',
};

export const illustrations = {
  avatar: avatarAsset,
  camera: cameraAsset,
  closet: closetAsset,
  home: homeAsset,
  profile: profileAsset,
  recap: recapAsset,
  search: searchAsset,
  streak: streakAsset,
  taste: tasteAsset,
};

export const referenceImages = {
  avatar: illustrations.avatar,
  blackTee: blackTeeAsset,
  blazer: blazerAsset,
  blueJeans: blueJeansAsset,
  bomber: bomberAsset,
  boots: bootsAsset,
  chinos: chinosAsset,
  coat: coatAsset,
  crewneck: crewneckAsset,
  denim: denimAsset,
  dress: dressAsset,
  flannel: flannelAsset,
  graphic: graphicAsset,
  greytee: greyteeAsset,
  hoodie: hoodieAsset,
  intro: introAsset,
  jeans: jeansAsset,
  kurta: kurtaAsset,
  leather: leatherAsset,
  loafers: loafersAsset,
  oxford: oxfordAsset,
  runners: runnersAsset,
  sandals: sandalsAsset,
  scarf: scarfAsset,
  shirt: shirtAsset,
  shorts: shortsAsset,
  skirt: skirtAsset,
  sneakers: sneakersAsset,
  stripeShirt: stripeShirtAsset,
  stripeTee: stripeTeeAsset,
  sunglasses: sunglassesAsset,
  sweatshirt: sweatshirtAsset,
  tee: teeAsset,
  trousers: trousersAsset,
  whiteSneakers: whiteSneakersAsset,
};
export type PhotoKey = keyof typeof referenceImages;
