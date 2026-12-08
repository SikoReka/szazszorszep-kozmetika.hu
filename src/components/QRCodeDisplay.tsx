import React, { useState } from 'react';

interface QRCodeDisplayProps {
  value: string;
  size?: number;
  className?: string;
}

export const QRCodeDisplay: React.FC<QRCodeDisplayProps> = ({
  value,
  size = 200,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(
    value
  )}&color=4a3525&bgcolor=ffffff&margin=1`;

  return (
    <div
      className={`qr-display-container ${className}`}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '12px',
        background: '#ffffff',
        borderRadius: '16px',
        boxShadow: '0 8px 24px rgba(190, 150, 109, 0.18)',
        border: '1px solid rgba(190, 150, 109, 0.25)',
      }}
    >
      {!imgFailed ? (
        <img
          src={qrUrl}
          alt="Hűségkártya QR Kód"
          width={size}
          height={size}
          onError={() => setImgFailed(true)}
          style={{ display: 'block', borderRadius: '8px' }}
        />
      ) : (
        <div
          style={{
            width: size,
            height: Math.min(size, 110),
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: '12px',
            background: '#faf9f6',
            borderRadius: '10px',
            border: '1px dashed #d4af37',
            color: '#4a3525',
            fontSize: '0.82rem',
          }}
        >
          <strong>Kártya azonosító</strong>
          <code style={{ marginTop: 6, fontSize: '0.9rem', fontWeight: 700, wordBreak: 'break-all' }}>{value}</code>
        </div>
      )}
    </div>
  );
};
