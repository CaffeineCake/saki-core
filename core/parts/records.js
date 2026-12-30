export const whoOf = (r, mine) => (r.speaker === 'person' ? 'user' : r.who?.trim() || mine);
export const CATEGORY_BOOK = {
    person: ['family', 'friend', 'partner', 'coworker', 'pet', 'assistant', 'other'],
    place: ['home', 'city', 'country', 'venue', 'shop', 'nature', 'school', 'workplace'],
    food: ['meal', 'dish', 'drink', 'snack', 'ingredient', 'restaurant'],
    health: ['illness', 'symptom', 'treatment', 'fitness', 'body', 'sleep'],
    thing: ['device', 'clothing', 'vehicle', 'furniture', 'tool', 'gift', 'collection', 'plant', 'other'],
    media: ['book', 'movie', 'show', 'music', 'game', 'podcast', 'art', 'news'],
    activity: ['hobby', 'sport', 'travel', 'event', 'class', 'volunteer', 'craft', 'cooking'],
    work: ['job', 'project', 'study', 'career', 'meeting'],
    money: ['purchase', 'price', 'income', 'saving', 'bill', 'donation'],
    home: ['chore', 'repair', 'garden', 'decor', 'moving'],
    time: ['date', 'schedule', 'duration', 'routine'],
};
export const ACTIONS = ['see', 'do', 'eat', 'drink', 'go', 'give', 'receive', 'buy', 'meet', 'work', 'have', 'like', 'learn', 'make', 'use', 'say'];
export const STATUSES = ['done', 'not', 'plan'];
export const validCategory = (cat) => {
    if (typeof cat !== 'string')
        return false;
    const [top, mid, more] = cat.split('.');
    return more === undefined && top !== undefined && mid !== undefined && (CATEGORY_BOOK[top]?.includes(mid) ?? false);
};
export const midOf = (cat) => (cat && validCategory(cat) ? cat : null);
export function categoryList() {
    return Object.entries(CATEGORY_BOOK).map(([top, mids]) => `${top}: ${mids.map((m) => `${top}.${m}`).join(' ')}`).join('\n');
}
