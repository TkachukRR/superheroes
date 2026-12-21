import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './shared/services/auth.guard';
import { checkFavouritesGuard } from './shared/services/check-favourites.guard';

// Every page is lazy-loaded, so the first load only downloads the login page.
export const routes: Routes = [
	{ path: '', pathMatch: 'full', redirectTo: '/user/search' },
	{
		path: 'login',
		loadComponent: () => import('./components/login-page/login-page.component').then(m => m.LoginPageComponent),
		canActivate: [guestGuard]
	},
	{
		path: 'user',
		// Children too: after Log out no page under /user opens by URL.
		canActivate: [authGuard],
		canActivateChild: [authGuard],
		children: [
			{ path: '', pathMatch: 'full', redirectTo: '/user/search' },
			{
				path: 'search',
				loadComponent: () =>
					import('./components/hero-search-page/hero-search-page.component').then(m => m.HeroSearchPageComponent)
			},
			{
				path: 'info',
				loadComponent: () => import('./components/user-info-page/user-info-page.component').then(m => m.UserInfoPageComponent),
				children: [
					{ path: '', pathMatch: 'full', redirectTo: '/user/info/heroes' },
					{
						path: 'heroes',
						loadComponent: () => import('./components/user-heroes/user-heroes.component').then(m => m.UserHeroesComponent)
					},
					{
						path: 'battles',
						loadComponent: () =>
							import('./components/user-battles-history/user-battles-history.component').then(m => m.UserBattlesHistoryComponent)
					},
					{
						path: 'powerups',
						loadComponent: () =>
							import('./components/user-powersups/user-powersups.component').then(m => m.UserPowersupsComponent)
					}
				]
			}
		]
	},
	{
		path: 'hero-info/:hero',
		loadComponent: () => import('./shared/components/hero-info-page/hero-info-page.component').then(m => m.HeroInfoPageComponent),
		canActivate: [authGuard]
	},
	{
		path: 'battle',
		loadComponent: () => import('./components/battle-page/battle-page.component').then(m => m.BattlePageComponent),
		canActivate: [authGuard, checkFavouritesGuard]
	},
	{
		path: 'leaderboard',
		loadComponent: () => import('./components/leaderboard-page/leaderboard-page.component').then(m => m.LeaderboardPageComponent)
	},
	{ path: '**', redirectTo: '/user/search' }
];
