import React from 'react';

export const BackgroundLayer = () => {
  return (
    <div className="fixed inset-0 w-full h-full -z-50 pointer-events-none bg-[#0b0e14]">
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(37, 99, 235, 0.14), transparent)',
        }}
      />
    </div>
  );
};

export default BackgroundLayer;
