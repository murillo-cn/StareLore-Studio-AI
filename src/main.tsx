import {Component,StrictMode,type ErrorInfo,type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {lazy,Suspense} from 'react';
import {Studio} from './features/studio/Studio';
import {ProjectLoading} from './components/ProjectLoading';
import {TooltipProvider} from './components/Tooltip';
import {ProjectErrorState} from './components/ProjectErrorState';
import {startTheme} from './lib/theme';
import './styles.css';
import './components/modal.css';
// O Space e o Motion mantêm o editor do OnunSpace; o resto do app é o Estúdio.
const App=lazy(()=>import('./App'));
class ErrorBoundary extends Component<{children:ReactNode},{error:boolean}>{state={error:false};static getDerivedStateFromError(){return{error:true};}componentDidCatch(_error:Error,_info:ErrorInfo){}render(){return this.state.error?<ProjectErrorState/>:this.props.children;}}
if('estudioApp' in window)document.documentElement.dataset.app='1';
startTheme();
createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><TooltipProvider delayDuration={350} skipDelayDuration={100}>{/^\/(space|motion|library)\/?$/.test(location.pathname)?<Suspense fallback={<ProjectLoading/>}><App/></Suspense>:<Studio/>}</TooltipProvider></ErrorBoundary></StrictMode>);
