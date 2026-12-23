"""How loud each part stands (dB), and one hand on the master over the film (frame, dB)."""
TRIM = {'basses': 4, 'tuba': 13, 'pedal': 0, 'ground': 0, 'lows': 4, 'violins': 2, 'violins2': 5, 'violas': 4, 'cellos': 4, 'cello1': 12, 'violin1': 8, 'left': 4, 'right': 4, 'horns': 4, 'horns2': 4, 'trombones': 8, 'trumpets': 9, 'flute': 8, 'choir': 0, 'singer': 6, 'second': 5, 'afar': 0, 'men': 3, 'cleft': 0, 'cright': 0, 'piano': -4, 'harp': 0, 'bells': 0, 'glass': 4, 'gong': 4, 'planks': 2, 'timpani': 7, 'drum': -3, 'boots': -4, 'far': -4, 'sky': -4, 'wood': 0, 'water': 0, 'air': 0, 'page': -4, 'floor': 0, 'fire': 0, 'turn': 0, 'breath': 0}
RIDES = [(0, 0), (1056, 0), (1096, -3), (1098, -3.2), (1114, -3.8), (1116, -6.8), (1175, -8), (1177, -4.5), (1193, -4), (1195, 0), (1322, 0), (1326, -3), (1372, -3), (1380, 0), (1610, 0), (1622, -3.5), (1638, -9.5), (1716, -9.2), (1779, -9.0), (1781, -3), (1793, -1), (1794, -2.4), (1798, -1.4), (1868, -.8), (1880, 0), (2322, 0)]   # the burst (1098) opens louder than what climbs to it; the run (1638 to 1779) stands back, so that the ground at 1794 lands
AUTO = {}
TARGET, CEILING = -16.0, -1.2
# within one scene, against the rest of the film
LIFT = {
 's01': {'wood': -6, 'singer': 1, 'boots': -1, 'water': 4},
 's02': {'basses': 12.5, 'cellos': 16, 'ground': 3, 'water': 3},
 's04': {'second': 7, 'cellos': 1},
 's05': {'page': -5, 'singer': 9, 'boots': -2},
 'theme1': {'horns': 7, 'violas': 4, 'violins': 6, 'violins2': 4, 'basses': 6, 'cellos': 1, 'boots': -5, 'planks': 1, 'timpani': 3, 'drum': 3},
 's07': {'cellos': 3, 'violas': 3},
 's09': {'piano': -6, 'glass': 6, 'boots': 1, 'far': 2},
 's10': {'cello1': -3},
 's13': {'fire': -7, 'planks': 4, 'timpani': 3, 'basses': 4, 'cellos': 3},
 's14': {'men': 5, 'fire': -1},
 's15': {'violin1': 2, 'singer': 6, 'turn': -2, 'planks': 1, 'drum': 3},
 's16': {'drum': 5, 'planks': 4, 'glass': 1, 'timpani': 1},
 's20': {'left': 6, 'right': 5, 'cleft': 3, 'cright': 4, 'men': 2},
 's21': {'wood': 3, 'drum': 3, 'sky': 9},
 's31': {'singer': 3.5, 'wood': -3},
 's23': {'violin1': 8, 'boots': 8, 'far': 5},
 's24': {'page': -4, 'second': 5, 'singer': 8, 'planks': 6, 'cellos': 2, 'violas': 2, 'violins': 2, 'basses': 5, 'drum': 5, 'timpani': 2, 'gong': -2},
 'full': {'trombones': -6, 'tuba': -5, 'violins': 2.5, 'violins2': 1, 'trumpets': 5, 'choir': 1, 'planks': 8, 'drum': 10.5, 'timpani': 3, 'second': 6, 'basses': 2.5, 'boots': -4, 'cellos': -1.5, 'violas': -1, 'horns': 1},
 's27': {'trombones': -6, 'tuba': -4, 'violins': 1, 'violins2': 1, 'choir': 2, 'horns': 1, 'trumpets': 1.5, 'planks': -1, 'gong': -2, 'boots': -4, 'drum': -4, 'timpani': -3},
 's28': {'lows': 3.5, 'men': 4},
 's29': {'cellos': 9, 'violas': 9, 'flute': 2, 'singer': 1.5},
 's30': {'piano': -7, 'second': 7, 'page': 5, 'cellos': 6, 'basses': 5, 'violas': 5, 'violins2': 5, 'choir': 5, 'drum': 2}}
