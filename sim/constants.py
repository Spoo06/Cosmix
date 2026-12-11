"""Physical constants in SI units for COSMIX planetary models."""

G_SI = 6.67430e-11  # Gravitational constant [m^3 kg^-1 s^-2]
SIGMA_SB = 5.670374419e-8  # Stefan-Boltzmann constant [W m^-2 K^-4]
K_BOLTZMANN = 1.380649e-23  # Boltzmann constant [J K^-1]

M_SUN = 1.98847e30  # Solar mass [kg]
L_SUN = 3.828e26  # Solar luminosity [W]
AU_M = 1.495978707e11  # Astronomical unit [m]

M_EARTH = 5.97219e24  # Earth mass [kg]
R_EARTH = 6.371e6  # Earth mean radius [m]
RHO_EARTH = M_EARTH / ((4.0 / 3.0) * 3.141592653589793 * (R_EARTH**3))

M_LUNA = 7.342e22  # Lunar mass [kg]
R_LUNA = 1.7374e6  # Lunar radius [m]
A_LUNA_M = 3.844e8  # Lunar semi-major axis [m]

SECONDS_PER_HOUR = 3600.0
SECONDS_PER_DAY = 86400.0
EARTH_SIDEREAL_DAY_H = 23.9344696
EARTH_ROTATION_OMEGA = 2.0 * 3.141592653589793 / (EARTH_SIDEREAL_DAY_H * SECONDS_PER_HOUR)
EARTH_SOLAR_CONSTANT = L_SUN / (4.0 * 3.141592653589793 * (AU_M**2))  # ~1361.17 W/m^2

# Mean molar mass of dry Earth air [kg/mol] and Avogadro constant for scale height
MOLAR_MASS_AIR = 0.0289647
AVOGADRO = 6.02214076e23
MEAN_AIR_MOLECULE_KG = MOLAR_MASS_AIR / AVOGADRO
