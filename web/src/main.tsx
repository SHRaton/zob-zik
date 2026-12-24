import { LazyMotion, MotionConfig, domMin } from 'motion/react';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { useEffects } from './lib/effects';
import { Toaster } from './lib/toast';
import './styles.css';

function Animations({ children }: { children: ReactNode }) {
  const { calm } = useEffects();
  return (
    <LazyMotion features={domMin} strict>
      <MotionConfig reducedMotion={calm ? 'always' : 'never'}>{children}</MotionConfig>
    </LazyMotion>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Animations>
      <AuthProvider>
        <App />
      </AuthProvider>
      <Toaster />
    </Animations>
  </StrictMode>,
);
