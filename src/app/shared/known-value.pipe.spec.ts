import { KnownValuePipe } from './known-value.pipe';

describe('KnownValuePipe', () => {
	const pipe = new KnownValuePipe();

	it.each([
		[["6'3", '191 cm'], "6'3 / 191 cm"],
		[['-', '0 cm'], 'Unknown'],
		[['- lb', '101 kg'], '101 kg'],
		['Blue', 'Blue'],
		['null', 'Unknown'],
		['-', 'Unknown'],
		[undefined, 'Unknown']
	])('%j is shown as %s', (value, shown) => {
		expect(pipe.transform(value)).toBe(shown);
	});
});
