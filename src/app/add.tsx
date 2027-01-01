import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/store';
import { CATEGORY } from '../domain/catalog';
import { uid } from '../domain/dates';
import { applyPhotoAnalysis, photoVersion } from '../domain/photo-draft';
import { canSavePhoto, type PhotoIssue, type PhotoStatus } from '../domain/photo-quality';
import type { Item } from '../domain/types';
import { PhotoProcessingError, processPhoto, type PhotoStage } from '../features/add/process';
import { persistPhoto } from '../features/add/photos';
import { ReviewSwipe } from '../features/add/ReviewSwipe';
import { TagEditor } from '../features/closet/TagEditor';
import { cue } from '../sound/feedback';
import { Illustration, Action, Arrival, Glyph, Header, IconButton, Label, Pill } from '../features/yellow/ui';
import { ProcessedPhoto } from '../features/yellow/motion';
import { Y } from '../features/yellow/design';

type Job = { stage?: PhotoStage | 'queued'; status?: PhotoStatus; error?: string; retryable?: boolean; review?: boolean; issues?: PhotoIssue[] };
/** A group photo and the per-person crops it was split into. */
type Group = { original: string; subjects: string[]; chosen?: number };
const STAGES = { queued: 'Waiting to process…', checking: 'Checking your photo…', cutout: 'Preparing an optional cut-out…', analyzing: 'Reading tags on your device…', photographing: 'Preparing your photo…' };

export default function AddClothes() {
  const insets = useSafeAreaInsets();
  const [drafts, setDrafts] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [transparentPhotos, setTransparentPhotos] = useState<Record<string, boolean>>({});
  const [originals, setOriginals] = useState<Record<string, boolean>>({});
  const [editTags, setEditTags] = useState(false);
  const [groups, setGroups] = useState<Record<string, Group>>({});
  const pickingRef = useRef(false);
  const alive = useRef(true);
  const requests = useRef<Record<string, AbortController>>({});
  const reviewed = useRef(new Set<string>());
  const edited = useRef<Record<string, (keyof Item)[]>>({});
  // Photos already narrowed to one person skip the group check on recheck.
  const singles = useRef(new Set<string>());
  useEffect(() => {
    alive.current = true;
    const controllers = requests.current;
    return () => { alive.current = false; Object.values(controllers).forEach((c) => c.abort()); };
  }, []);
  const current = drafts[index];
  const job = current ? jobs[current.id] : undefined;
  const useTransparent = !!current && !!transparentPhotos[current.id];
  const useOriginal = !!current && !!originals[current.id];
  const ready = !!current && canSavePhoto(job?.status, !!job?.stage, !!job?.review, current.colors, !!current.cutoutImageUri || !!current.studioImageUri || !!current.cutout || !!current.originalImageUri);

  const update = (patch: Partial<Item>) => {
    if (!current) return;
    edited.current[current.id] = [...new Set([...(edited.current[current.id] ?? []), ...Object.keys(patch) as (keyof Item)[]])];
    setDrafts((all) => all.map((i) => i.id === current.id ? { ...i, ...patch } : i));
  };

  async function processOne(item: Item) {
    if (!alive.current || reviewed.current.has(item.id)) return;
    requests.current[item.id]?.abort();
    const controller = new AbortController();
    requests.current[item.id] = controller;
    const active = () => alive.current && !controller.signal.aborted && requests.current[item.id] === controller;
    setJobs((all) => ({ ...all, [item.id]: { stage: 'checking' } }));
    try {
      const analysis = await processPhoto(item.originalImageUri ?? item.imageUri!, useStore.getState().items, {
        signal: controller.signal,
        onStage: (stage) => { if (active()) setJobs((all) => ({ ...all, [item.id]: { stage } })); },
        single: singles.current.has(item.id),
      });
      if (!active()) return;
      if (analysis.status === 'choose_subject' && analysis.subjects) {
        const subjects = analysis.subjects;
        setGroups((all) => ({ ...all, [item.id]: { original: item.originalImageUri ?? item.imageUri!, subjects } }));
        setJobs((all) => ({ ...all, [item.id]: { status: 'choose_subject', issues: analysis.issues } }));
        cue('pop');
        return;
      }
      if (analysis.stickerUri) analysis.stickerUri = persistPhoto(analysis.stickerUri);
      if (analysis.studioUri) analysis.studioUri = persistPhoto(analysis.studioUri);
      setDrafts((all) => all.map((i) => i.id === item.id ? applyPhotoAnalysis(i, analysis, edited.current[i.id]) : i));
      const review = !!analysis.studioGenerated || !!analysis.textRepaired || !analysis.category || !analysis.pattern || !analysis.style || !analysis.colors.length || Object.values(analysis.hints).some((h) => h?.policy !== 'solid');
      setJobs((all) => ({ ...all, [item.id]: { status: analysis.status, issues: analysis.issues, review } }));
      cue(analysis.status === 'ready' ? 'peel' : 'negative');
    } catch (e) {
      if (!active()) return;
      setJobs((all) => ({ ...all, [item.id]: { status: 'unavailable', error: e instanceof Error ? e.message : 'Photo processing failed. Please try again.', retryable: !(e instanceof PhotoProcessingError) || e.retryable } }));
      cue('negative');
    }
  }

  /** Narrow a group photo to one person's outfit, then process that crop. */
  function chooseSubject(item: Item, k: number) {
    const group = groups[item.id];
    if (!group?.subjects[k]) return;
    const uri = group.subjects[k];
    cue('chip');
    singles.current.add(item.id);
    delete edited.current[item.id];
    setOriginals((all) => ({ ...all, [item.id]: false }));
    setGroups((all) => ({ ...all, [item.id]: { ...group, chosen: k } }));
    const next = { ...item, imageUri: uri, originalImageUri: uri, cutoutImageUri: undefined, studioImageUri: undefined, cutout: false };
    setDrafts((all) => all.map((i) => i.id === item.id ? next : i));
    void processOne(next);
  }

  function continueWithWholePhoto(item: Item) {
    const group = groups[item.id];
    if (!group) return;
    requests.current[item.id]?.abort();
    singles.current.add(item.id);
    const next = { ...item, imageUri: group.original, originalImageUri: group.original,
      cutoutImageUri: undefined, studioImageUri: undefined, cutout: false };
    setGroups((all) => { const nextGroups = { ...all }; delete nextGroups[item.id]; return nextGroups; });
    setOriginals((all) => ({ ...all, [item.id]: false }));
    setDrafts((all) => all.map((i) => i.id === item.id ? next : i));
    void processOne(next);
  }

  function reopenGroup(item: Item) {
    const group = groups[item.id];
    if (!group) return;
    requests.current[item.id]?.abort();
    singles.current.delete(item.id);
    setEditTags(false);
    setDrafts((all) => all.map((i) => i.id === item.id ? { ...i, imageUri: group.original, originalImageUri: group.original, cutoutImageUri: undefined, studioImageUri: undefined, cutout: false } : i));
    setJobs((all) => ({ ...all, [item.id]: { status: 'choose_subject' } }));
  }

  async function pick(camera: boolean, replaceId?: string) {
    if (pickingRef.current) return;
    pickingRef.current = true; setPicking(true); setError('');
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { setError('Allow camera access to take a photo, or choose one from your library.'); return; }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: !replaceId, selectionLimit: replaceId ? 1 : 20 });
      if (result.canceled || !alive.current) return;
      cue('shutter');
      const fresh: Item[] = result.assets.map((asset) => {
        const uri = persistPhoto(asset.uri);
        const id = replaceId ?? uid();
        requests.current[id]?.abort(); delete edited.current[id]; singles.current.delete(id);
        setGroups((all) => { const rest = { ...all }; delete rest[id]; return rest; });
        setOriginals((all) => ({ ...all, [id]: false }));
        return { id, name: 'New piece', category: 'tshirt', colors: [], pattern: 'plain', style: 'minimal', warmth: 2, rainOk: true, imageUri: uri, originalImageUri: uri, wearCount: 0, neverPairWith: [], createdAt: new Date().toISOString() };
      });
      setEditTags(false);
      if (replaceId) setDrafts((all) => all.map((i) => i.id === replaceId ? fresh[0] : i));
      else { setDrafts(fresh); setIndex(0); }
      setJobs((all) => ({ ...all, ...Object.fromEntries(fresh.map((i) => [i.id, { stage: 'queued' }])) }));
      let cursor = 0;
      void Promise.all(Array.from({ length: Math.min(2, fresh.length) }, async () => {
        while (cursor < fresh.length && alive.current) await processOne(fresh[cursor++]);
      }));
    } catch { if (alive.current) setError('The photo could not be opened. Please try again.'); }
    finally { pickingRef.current = false; if (alive.current) setPicking(false); }
  }

  function savePhoto() {
    if (!current || reviewed.current.has(current.id) || !ready) return;
    reviewed.current.add(current.id);
    requests.current[current.id]?.abort();
    const chosen = photoVersion(current, useOriginal, useTransparent);
    useStore.getState().addItems([{ ...chosen, name: current.name.trim() || CATEGORY[current.category]?.label || 'New piece' }]);
    cue('success');
    if (index + 1 < drafts.length) { setIndex((n) => n + 1); setEditTags(false); setError(''); }
    else router.replace('/(tabs)/closet');
  }
  function skipPhoto() {
    if (!current || reviewed.current.has(current.id)) return;
    reviewed.current.add(current.id);
    requests.current[current.id]?.abort();
    cue('swish');
    if (index + 1 < drafts.length) { setIndex((n) => n + 1); setEditTags(false); setError(''); }
    else router.replace('/(tabs)/closet');
  }
  function close() {
    if (current) Alert.alert('Leave this deck?', 'Saved pieces are already in your closet. Unreviewed photos will not be added.', [{ text: 'Keep reviewing', style: 'cancel' }, { text: 'Leave', onPress: () => router.replace('/(tabs)/closet') }]);
    else router.replace('/(tabs)/closet');
  }

  return <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: Y.surface }} contentContainerStyle={{ paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: insets.bottom + 24 }}>
    <Header title={current ? 'Your piece' : 'Add clothes'} subtitle={current ? `Photo ${index + 1} of ${drafts.length}` : 'Review each piece before saving'}><IconButton glyph="close" label="Close" onPress={close} style={{ backgroundColor: Y.white }} /></Header>
    <View style={{ paddingHorizontal: Y.gutter, paddingTop: 16, gap: Y.sectionGap }}>
      {current ? <ReviewSwipe key={current.id} canSave={ready && !picking} onSave={savePhoto} onSkip={skipPhoto}><Arrival style={{ backgroundColor: Y.white, padding: 12, borderRadius: Y.cardRadius }}>
        <View style={{ aspectRatio: 1, borderRadius: 16, overflow: 'hidden' }}><ProcessedPhoto key={`${current.originalImageUri}:${useOriginal}:${useTransparent}`} item={photoVersion(current, useOriginal, useTransparent)} /></View>
        {job?.status === 'ready' && <View style={{ padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {current.studioImageUri && <Pill label={current.studioGenerated ? "Generated" : "Studio"} selected={!useOriginal && !useTransparent} onPress={() => { setOriginals((all) => ({ ...all, [current.id]: false })); setTransparentPhotos((all) => ({ ...all, [current.id]: false })); }} />}
            {current.cutoutImageUri && <Pill label="Cut-out" selected={!useOriginal && (useTransparent || !current.studioImageUri)} onPress={() => { setOriginals((all) => ({ ...all, [current.id]: false })); setTransparentPhotos((all) => ({ ...all, [current.id]: true })); }} />}
            <Pill label="Original" selected={useOriginal || (!current.cutoutImageUri && !current.studioImageUri)} onPress={() => setOriginals((all) => ({ ...all, [current.id]: true }))} />
          </View>
          <Label size={12} color={Y.grey}>{useOriginal ? 'Original photo · background kept' : current.studioImageUri && !useTransparent ? current.studioGenerated ? 'Generated product photo · compare with original' : 'Original garment · studio background' : current.cutoutImageUri ? 'Cut-out preview · check the whole item' : 'Original photo · check the whole item'}</Label>
          {!current.studioGenerated && <Label size={12} color={Y.grey}>Your garment is kept from the original photo. Detected overlay text is repaired locally; compare with Original before saving. Cropped areas are not reconstructed.</Label>}
          <TextInput accessibilityLabel="Name" value={current.name} onChangeText={(name) => update({ name })} style={{ fontFamily: Y.font, fontSize: 19, color: Y.ink, paddingVertical: 8 }} />
          <Label size={13}>{CATEGORY[current.category]?.label} · {current.colors.join(', ')} · {current.pattern} · {current.style}</Label>
          <Pressable accessibilityRole="button" onPress={() => setEditTags((v) => !v)} style={{ minHeight: 48, justifyContent: 'center' }}><Label size={15} style={{ fontFamily: Y.medium }}>Edit attributes {editTags ? '−' : '＋'}</Label></Pressable>
          {editTags && <TagEditor tags={current} onChange={update} />}
        </View>}
      </Arrival></ReviewSwipe> : <View style={{ gap: Y.sectionGap }}>
        <View style={{ padding: 20, backgroundColor: Y.white, borderRadius: Y.cardRadius, gap: 12 }}>
          <Illustration name="camera" size={132} />
          <Label size={28} style={{ textAlign: 'center', fontFamily: Y.serif }}>One piece at a time</Label>
          <Label size={16} color={Y.grey} style={{ textAlign: 'center', lineHeight: 22 }}>
            Lay the garment flat or hang it against a plain background. Use good light and keep the whole piece in frame.
          </Label>
        </View>
        <Action accent label={picking ? 'Opening camera…' : 'Take a photo'} disabled={picking} onPress={() => pick(true)} />
        <Action white label="Choose from photos" disabled={picking} onPress={() => pick(false)} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 }}>
          <Glyph name="lock" size={18} color={Y.grey} />
          <Label size={14} color={Y.grey} style={{ flex: 1 }}>Photos are tagged on this device. You can edit the tags before saving.</Label>
        </View>
      </View>}
      {error ? <Label size={14}>{error}</Label> : null}
      {current && job?.stage && <View accessibilityLiveRegion="polite" style={{ backgroundColor: Y.yellow, padding: 18, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 12 }}><ActivityIndicator color={Y.ink} /><View style={{ flex: 1 }}><Label size={15}>{STAGES[job.stage]}</Label><Label size={12}>{job.stage === 'photographing' ? 'Studio lighting and packaging cleanup. This can take a few minutes.' : 'Analysis runs on this device. Your photo is not sent to an ML server.'}</Label></View></View>}
      {current && job?.status === 'needs_retake' && <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ backgroundColor: Y.yellow, padding: 20, borderRadius: 24, gap: 10 }}><Label size={21}>Try a clearer photo</Label>{job.issues?.map((issue) => <Label key={issue.code} size={15}>{issue.message}</Label>)}<Label size={13}>This photo hasn’t been saved. Try one item or pair of shoes, steady hands and soft daylight.</Label><Action white label="Check photo again" onPress={() => processOne(current)} /></View>}
      {current && job?.status === 'choose_subject' && groups[current.id] && <View accessibilityLiveRegion="polite" style={{ backgroundColor: Y.yellow, padding: 20, borderRadius: 24, gap: 12 }}>
        <Label size={21}>Whose outfit?</Label>
        <Label size={15}>{`We found ${groups[current.id].subjects.length} possible outfit regions. Choose one, or continue with the whole photo.`}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {groups[current.id].subjects.map((uri, k) => <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`Add the outfit of person ${k + 1} from the left`} onPress={() => chooseSubject(current, k)} style={{ width: '47%', flexGrow: 1, maxWidth: '48.5%', backgroundColor: Y.white, borderRadius: 20, overflow: 'hidden' }}>
            <Image source={{ uri }} alt={`Person ${k + 1}`} resizeMode="cover" style={{ width: '100%', height: 220 }} />
            <View style={{ padding: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Label size={14}>Person {k + 1}</Label><Glyph name="arrow" size={16} /></View>
          </Pressable>)}
        </View>
        <Action white label="Use the whole photo" onPress={() => continueWithWholePhoto(current)} />
        <Label size={12}>Numbered left to right. To add more than one outfit, upload the photo again and choose the next person.</Label>
      </View>}
      {current && groups[current.id]?.chosen !== undefined && job?.status !== 'choose_subject' && <Pressable accessibilityRole="button" onPress={() => reopenGroup(current)} style={{ minHeight: 48, justifyContent: 'center' }}><Label size={14}>{`Person ${groups[current.id].chosen! + 1} of ${groups[current.id].subjects.length} · choose another person`}</Label></Pressable>}
      {current && job?.status === 'unavailable' && <View accessibilityRole="alert" style={{ backgroundColor: Y.yellow, padding: 20, borderRadius: 24, gap: 12 }}><Label size={20}>Couldn’t read this photo</Label><Label size={14}>{job.error ?? 'This photo could not be read on this device. Choose another photo or retry.'}</Label>{job.retryable !== false && <Action white label="Try again" onPress={() => processOne(current)} />}</View>}
      {current && job?.status === 'ready' && job.review && <View style={{ backgroundColor: Y.yellow, borderRadius: 22, padding: 18, gap: 12 }}><Label size={15}>{current.studioGenerated ? 'Compare with Original: check both items, colours, logos, shape and material. Generated areas can differ from the real product. Confirm only if they match.' : 'Check the whole item and the suggested attributes before saving. The studio preview only adds framing, background and shadow.'}</Label><Action white disabled={!current.colors.length} label={current.studioGenerated ? 'Photo and attributes match' : 'Attributes look right'} onPress={() => { setJobs((all) => ({ ...all, [current.id]: { ...all[current.id], review: false } })); setEditTags(false); cue('chip'); }} /></View>}
      {current && !job?.stage && <View style={{ gap: 8 }}><Action white label="Retake photo" disabled={picking} onPress={() => pick(true, current.id)} /><Action white label="Choose another photo" disabled={picking} onPress={() => pick(false, current.id)} /></View>}
      {current && <View style={{ gap: 10 }}><Label size={12} color={Y.grey}>Swipe left to skip. Once ready, swipe right to save.</Label><Action white label="Skip this photo" onPress={skipPhoto} /><Action label={index + 1 < drafts.length ? 'Save and next' : useOriginal || (!current.cutoutImageUri && !current.studioImageUri) ? 'Save original to closet' : 'Save to closet'} disabled={!ready || picking} onPress={savePhoto} /></View>}
    </View>
  </ScrollView>;
}
