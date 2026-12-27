import {Routes} from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent)
  },
  {
    path: 'trip/:id',
    loadComponent: () => import('./features/trip-details/trip-details.component').then(m => m.TripDetailsComponent)
  },
  {
    path: '**',
    redirectTo: ''
  }
];
