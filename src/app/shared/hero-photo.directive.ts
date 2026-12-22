import { Directive, computed, input, linkedSignal } from '@angular/core';
import { Hero } from './interfaces';

const NO_PHOTO = 'assets/images/no-photo.svg';
/** The same photos under the same hero ids, on a public CDN: https://github.com/akabab/superhero-api */
const CDN = 'https://cdn.jsdelivr.net/gh/akabab/superhero-api@0.3.0/api/images/md';

/**
 * Shows a hero's photo. The source site (superherodb.com) often answers with a bot check instead of the image,
 * so the CDN copy goes first, then the source, then a silhouette.
 */
@Directive({
	selector: 'img[appHeroPhoto]',
	host: { '[src]': 'src()', '(error)': 'tryNext()' }
})
export class HeroPhotoDirective {
	public readonly hero = input.required<Pick<Hero, 'id' | 'name' | 'image'>>({ alias: 'appHeroPhoto' });

	private readonly sources = computed(() => [cdnUrl(this.hero()), this.hero().image.url, NO_PHOTO]);
	private readonly index = linkedSignal({ source: () => this.sources().join(), computation: () => 0 });
	protected readonly src = computed(() => this.sources()[this.index()]);

	protected tryNext(): void {
		// The silhouette itself may fail too (offline); it is the last one, nothing more to try.
		this.index.update(index => Math.min(index + 1, this.sources().length - 1));
	}
}

/** File names there are "<id>-<name>.jpg", such as 538-ras-al-ghul.jpg. */
function cdnUrl({ id, name }: Pick<Hero, 'id' | 'name'>): string {
	const slug = name
		.toLowerCase()
		.replace(/'/g, '')
		.replace(/[^a-z0-9.!]+/g, '-');

	return `${CDN}/${id}-${slug}.jpg`;
}
