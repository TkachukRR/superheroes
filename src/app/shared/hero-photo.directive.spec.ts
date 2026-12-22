import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HeroPhotoDirective } from './hero-photo.directive';

const CDN = 'https://cdn.jsdelivr.net/gh/akabab/superhero-api@0.3.0/api/images/md';

@Component({
	selector: 'app-photo-host',
	imports: [HeroPhotoDirective],
	template: '<img [appHeroPhoto]="hero()" alt="Hero" />'
})
class PhotoHostComponent {
	public readonly hero = signal({ id: '70', name: 'Batman', image: { url: 'https://img.test/639.jpg' } });
}

describe('HeroPhotoDirective', () => {
	async function render() {
		const fixture = TestBed.createComponent(PhotoHostComponent);
		await fixture.whenStable();
		const image: HTMLImageElement = fixture.nativeElement.querySelector('img');
		const fail = async () => {
			image.dispatchEvent(new Event('error'));
			await fixture.whenStable();
		};

		return { fixture, image, fail };
	}

	it('tries the CDN, then the source, then shows the placeholder and stays there', async () => {
		const { image, fail } = await render();
		expect(image.getAttribute('src')).toBe(`${CDN}/70-batman.jpg`);

		await fail();
		expect(image.getAttribute('src')).toBe('https://img.test/639.jpg');

		await fail();
		expect(image.getAttribute('src')).toBe('assets/images/no-photo.svg');

		await fail();
		expect(image.getAttribute('src')).toBe('assets/images/no-photo.svg');
	});

	it('starts from the CDN again for the next hero', async () => {
		const { fixture, image, fail } = await render();
		await fail();
		await fail();

		fixture.componentInstance.hero.set({ id: '332', name: 'Hulk', image: { url: 'https://img.test/83.jpg' } });
		await fixture.whenStable();
		expect(image.getAttribute('src')).toBe(`${CDN}/332-hulk.jpg`);
	});

	it.each([
		['538', "Ra's Al Ghul", '538-ras-al-ghul.jpg'],
		['353', 'James T. Kirk', '353-james-t.-kirk.jpg'],
		['114', 'Bling!', '114-bling!.jpg'],
		['620', 'Spider-Man', '620-spider-man.jpg']
	])('builds the file name of hero %s (%s)', async (id, name, file) => {
		const { fixture, image } = await render();
		fixture.componentInstance.hero.set({ id, name, image: { url: 'https://img.test/1.jpg' } });
		await fixture.whenStable();
		expect(image.getAttribute('src')).toBe(`${CDN}/${file}`);
	});
});
