import React from 'react';
import { Toaster } from 'react-hot-toast';

export default function AppToaster() {
  return (
    <Toaster
      position="top-center"
      gutter={10}
      containerStyle={{ top: 20, zIndex: 9999 }}
      toastOptions={{
        duration: 4200,
        className:
          '!bg-surface/95 !backdrop-blur-xl !text-text-primary !border !border-border !rounded-2xl !px-4 !py-3 !text-xs sm:!text-sm !font-medium !shadow-2xl !max-w-[420px]',
        success: {
          duration: 3800,
          className:
            '!bg-surface/95 !backdrop-blur-xl !text-text-primary !border !border-emerald-500/35 !rounded-2xl !px-4 !py-3 !text-xs sm:!text-sm !font-medium !shadow-2xl !max-w-[420px]',
          iconTheme: {
            primary: '#10b981',
            secondary: '#ffffff',
          },
        },
        error: {
          duration: 5000,
          className:
            '!bg-surface/95 !backdrop-blur-xl !text-text-primary !border !border-red-500/40 !rounded-2xl !px-4 !py-3 !text-xs sm:!text-sm !font-medium !shadow-2xl !max-w-[420px]',
          iconTheme: {
            primary: '#ef4444',
            secondary: '#ffffff',
          },
        },
        loading: {
          className:
            '!bg-surface/95 !backdrop-blur-xl !text-text-primary !border !border-brand/35 !rounded-2xl !px-4 !py-3 !text-xs sm:!text-sm !font-medium !shadow-2xl !max-w-[420px]',
        },
      }}
    />
  );
}
