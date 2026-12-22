import { Crosshair, Skull } from 'lucide-react';
import { ActionPad, PadPips } from '../ActionPad';

interface ActionButtonProps {
  color: string;
  deepColor: string;
  outline: string;
  label: string;
  size: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  /** Tank sudah gugur: tombol berubah abu-abu dan tidak bisa ditekan. */
  eliminated: boolean;
  /** Naik setiap kali input perlu dilepas paksa (pause, blur, pindah tab). */
  releaseToken: number;
  onPress: () => void;
  onRelease: () => void;
  ariaLabel: string;
}

/**
 * Tombol aksi satu pemain.
 *  - Tap: tembak 1 peluru.
 *  - Tahan: tembak 1 peluru lalu tank melaju maju selama ditahan.
 *
 * Tampilan dan logika sentuhnya ada di ../ActionPad (dipakai juga oleh Hungry Hippos).
 */
export function ActionButton({ hp, maxHp, ammo, maxAmmo, outline, ...rest }: ActionButtonProps) {
  return (
    <ActionPad
      {...rest}
      outline={outline}
      top={(m) => <PadPips count={maxHp} filled={hp} metrics={m} wide />}
      icon={(m) =>
        m.eliminated ? (
          <Skull size={m.iconSize} color="#8A8192" strokeWidth={2.4} />
        ) : (
          <Crosshair size={m.iconSize} color={outline} strokeWidth={2.6} />
        )
      }
      bottom={(m) => <PadPips count={maxAmmo} filled={ammo} metrics={m} />}
    />
  );
}

