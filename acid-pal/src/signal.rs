//! One signal in the native synth, two independent oscillator signals in
//! the comparison player. Time-dependent state always stays in its own lane.
use std::ops::{Add, Div, Mul, Sub};

pub(crate) trait Signal:
    Copy
    + Add<Output = Self>
    + Sub<Output = Self>
    + Mul<Output = Self>
    + Div<Output = Self>
    + Mul<f64, Output = Self>
    + Div<f64, Output = Self>
{
    fn splat(value: f64) -> Self;
    fn map(self, f: impl Fn(f64) -> f64) -> Self;
}

impl Signal for f64 {
    fn splat(value: f64) -> Self {
        value
    }
    fn map(self, f: impl Fn(f64) -> f64) -> Self {
        f(self)
    }
}

#[cfg(feature = "player")]
mod pair {
    use super::*;

    #[derive(Clone, Copy)]
    #[repr(align(16))]
    pub(crate) struct Pair(pub [f64; 2]);

    impl Signal for Pair {
        fn splat(value: f64) -> Self {
            Self([value; 2])
        }
        fn map(self, f: impl Fn(f64) -> f64) -> Self {
            Self([f(self.0[0]), f(self.0[1])])
        }
    }

    macro_rules! binary {
        ($op:ident, $method:ident, $symbol:tt) => {
            impl $op for Pair {
                type Output = Pair;
                #[inline(always)]
                fn $method(self, other: Pair) -> Pair {
                    Pair([self.0[0] $symbol other.0[0], self.0[1] $symbol other.0[1]])
                }
            }
        };
    }
    binary!(Add, add, +);
    binary!(Sub, sub, -);
    binary!(Mul, mul, *);
    binary!(Div, div, /);
    impl Mul<f64> for Pair {
        type Output = Self;
        fn mul(self, k: f64) -> Self {
            self * Self::splat(k)
        }
    }
    impl Div<f64> for Pair {
        type Output = Self;
        fn div(self, k: f64) -> Self {
            self / Self::splat(k)
        }
    }
}

#[cfg(feature = "player")]
pub(crate) use pair::Pair;
