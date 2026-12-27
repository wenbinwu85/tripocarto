import {BucketList, DEFAULT_CURRENCY, Trip} from '../models/trip.model';
import {AppLocale} from '../i18n/en';

function buildEuroTrip(isZh: boolean): Trip {
  return {
    id: '1',
    name: isZh ? '2023 欧洲之行' : 'Euro Trip 2023',
    description: isZh
      ? '背包穿越西欧经典城市：伦敦、巴黎、佛罗伦萨与罗马'
      : 'Backpacking across classic Western Europe: London, Paris, Florence & Rome',
    status: 'past',
    startDate: '2023-06-01',
    endDate: '2023-06-14',
    createdAt: '2023-05-01T10:00:00.000Z',
    updatedAt: '2023-07-02T14:30:00.000Z',
    color: '#2563eb',
    stops: [
      {
        id: 's-london',
        name: isZh ? '伦敦，英国' : 'London, UK',
        lat: 51.5074,
        lng: -0.1278,
        countryCode: 'GB',
        countryName: isZh ? '英国' : 'United Kingdom',
        stay: {
          name: isZh ? '科文特花园亨丽埃塔酒店' : 'Henrietta Hotel Covent Garden',
          lat: 51.5112,
          lng: -0.1243,
          address: '14-15 Henrietta St, London',
        },
        days: [
          {
            id: 'd-lon-1',
            title: isZh ? '泰晤士河畔与西区' : 'Westminster & South Bank',
            activities: [
              {
                id: 'a-lon-1',
                title: isZh ? '大英博物馆' : 'British Museum',
                category: 'sight',
                time: '10:00',
                durationMinutes: 150,
                place: {name: isZh ? '大英博物馆' : 'British Museum', lat: 51.5194, lng: -0.127},
              },
              {
                id: 'a-lon-2',
                title: isZh ? '博罗市场午餐' : 'Borough Market Lunch',
                category: 'food',
                time: '13:30',
                durationMinutes: 75,
                place: {name: isZh ? '博罗市场' : 'Borough Market', lat: 51.5055, lng: -0.091},
              },
            ],
          },
          {
            id: 'd-lon-2',
            title: isZh ? '伦敦塔与泰晤士步道' : 'Tower & Thames Walk',
            activities: [
              {
                id: 'a-lon-3',
                title: isZh ? '伦敦塔' : 'Tower of London',
                category: 'sight',
                time: '09:30',
                durationMinutes: 150,
                place: {name: isZh ? '伦敦塔' : 'Tower of London', lat: 51.5081, lng: -0.0759},
              },
              {
                id: 'a-lon-4',
                title: isZh ? '泰特现代美术馆' : 'Tate Modern',
                category: 'activity',
                time: '14:30',
                durationMinutes: 120,
                place: {name: isZh ? '泰特现代美术馆' : 'Tate Modern', lat: 51.5076, lng: -0.0994},
              },
            ],
          },
          {
            id: 'd-lon-3',
            title: isZh ? '公园与酒吧晚宴' : 'Royal Parks & Soho',
            activities: [
              {
                id: 'a-lon-5',
                title: isZh ? '国家美术馆' : 'National Gallery',
                category: 'sight',
                time: '10:30',
                durationMinutes: 120,
                place: {name: isZh ? '国家美术馆' : 'National Gallery', lat: 51.5089, lng: -0.1283},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-lon-1',
            title: isZh ? '空中花园观景' : 'Sky Garden',
            category: 'sight',
            place: {name: isZh ? '空中花园' : 'Sky Garden', lat: 51.5113, lng: -0.0836},
          },
          {
            id: 'i-lon-2',
            title: isZh ? '诺丁山漫步' : 'Notting Hill',
            category: 'activity',
            place: {name: isZh ? '诺丁山' : 'Notting Hill', lat: 51.5117, lng: -0.2054},
          },
        ],
      },
      {
        id: 's-paris',
        name: isZh ? '巴黎，法国' : 'Paris, France',
        lat: 48.8566,
        lng: 2.3522,
        countryCode: 'FR',
        countryName: isZh ? '法国' : 'France',
        stay: {
          name: isZh ? '大力量酒店' : 'Hôtel Grand Powers',
          lat: 48.8687,
          lng: 2.3016,
          address: '52 Rue François 1er, Paris',
        },
        days: [
          {
            id: 'd-par-1',
            title: isZh ? '抵达巴黎与塞纳河夜游' : 'Arrival & Seine Evening',
            activities: [
              {
                id: 'a-par-1',
                title: isZh ? '埃菲尔铁塔' : 'Eiffel Tower',
                category: 'sight',
                time: '17:00',
                durationMinutes: 120,
                place: {name: isZh ? '埃菲尔铁塔' : 'Eiffel Tower', lat: 48.8584, lng: 2.2945},
              },
            ],
          },
          {
            id: 'd-par-2',
            title: isZh ? '卢浮宫与杜乐丽花园' : 'Louvre & Tuileries',
            activities: [
              {
                id: 'a-par-2',
                title: isZh ? '卢浮宫参观' : 'Louvre Museum',
                category: 'sight',
                time: '09:30',
                durationMinutes: 180,
                place: {name: isZh ? '卢浮宫' : 'Louvre Museum', lat: 48.8606, lng: 2.3376},
                documentId: 'doc-eu-louvre',
                expenseId: 'exp-eu-louvre',
              },
              {
                id: 'a-par-3',
                title: isZh ? '花神咖啡馆下午茶' : 'Café de Flore',
                category: 'food',
                time: '15:00',
                durationMinutes: 60,
                place: {name: isZh ? '花神咖啡馆' : 'Café de Flore', lat: 48.854, lng: 2.3326},
              },
            ],
          },
          {
            id: 'd-par-3',
            title: isZh ? '奥赛与蒙马特高地' : 'Orsay & Montmartre',
            activities: [
              {
                id: 'a-par-4',
                title: isZh ? '奥赛博物馆' : 'Musée d’Orsay',
                category: 'sight',
                time: '10:00',
                durationMinutes: 120,
                place: {name: isZh ? '奥赛博物馆' : 'Musée d’Orsay', lat: 48.86, lng: 2.3266},
              },
              {
                id: 'a-par-5',
                title: isZh ? '圣心大教堂日落' : 'Sacré-Cœur Sunset',
                category: 'sight',
                time: '19:30',
                durationMinutes: 90,
                place: {name: isZh ? '圣心大教堂' : 'Sacré-Cœur', lat: 48.8867, lng: 2.3431},
              },
            ],
          },
          {
            id: 'd-par-4',
            title: isZh ? '玛黑区漫游' : 'Le Marais Stroll',
            activities: [
              {
                id: 'a-par-6',
                title: isZh ? '玛黑区法式烘焙早餐' : 'Du Pain et des Idées',
                category: 'food',
                time: '09:00',
                durationMinutes: 45,
                place: {name: 'Du Pain et des Idées', lat: 48.8712, lng: 2.3629},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-par-1',
            title: isZh ? '圣礼拜堂彩窗' : 'Sainte-Chapelle',
            category: 'sight',
            place: {name: isZh ? '圣礼拜堂' : 'Sainte-Chapelle', lat: 48.8554, lng: 2.345},
          },
          {
            id: 'i-par-2',
            title: isZh ? '皇家宫殿花园' : 'Palais-Royal Gardens',
            category: 'activity',
            place: {name: isZh ? '皇家宫殿花园' : 'Palais-Royal Gardens', lat: 48.8636, lng: 2.3376},
          },
        ],
      },
      {
        id: 's-florence',
        name: isZh ? '佛罗伦萨，意大利' : 'Florence, Italy',
        lat: 43.7696,
        lng: 11.2558,
        countryCode: 'IT',
        countryName: isZh ? '意大利' : 'Italy',
        stay: {
          name: isZh ? '斯帕代酒店' : 'Hotel Spadai',
          lat: 43.7745,
          lng: 11.2562,
          address: 'Via de’ Martelli 10, Florence',
        },
        days: [
          {
            id: 'd-flo-1',
            title: isZh ? '老桥与米开朗基罗广场' : 'Ponte Vecchio & Sunset',
            activities: [
              {
                id: 'a-flo-1',
                title: isZh ? '老桥漫步' : 'Ponte Vecchio',
                category: 'sight',
                time: '16:30',
                durationMinutes: 45,
                place: {name: isZh ? '老桥' : 'Ponte Vecchio', lat: 43.768, lng: 11.2531},
              },
              {
                id: 'a-flo-2',
                title: isZh ? '米开朗基罗广场日落' : 'Piazzale Michelangelo',
                category: 'sight',
                time: '19:30',
                durationMinutes: 60,
                place: {name: isZh ? '米开朗基罗广场' : 'Piazzale Michelangelo', lat: 43.7629, lng: 11.2651},
              },
            ],
          },
          {
            id: 'd-flo-2',
            title: isZh ? '文艺复兴大师之路' : 'Renaissance Highlights',
            activities: [
              {
                id: 'a-flo-3',
                title: isZh ? '乌菲兹美术馆' : 'Uffizi Gallery',
                category: 'sight',
                time: '09:00',
                durationMinutes: 150,
                place: {name: isZh ? '乌菲兹美术馆' : 'Uffizi Gallery', lat: 43.7678, lng: 11.2553},
              },
              {
                id: 'a-flo-4',
                title: isZh ? '圣母百花大教堂' : 'Florence Duomo',
                category: 'sight',
                time: '14:00',
                durationMinutes: 90,
                place: {name: isZh ? '圣母百花大教堂' : 'Duomo di Firenze', lat: 43.7731, lng: 11.256},
              },
            ],
          },
          {
            id: 'd-flo-3',
            title: isZh ? '中央市场与皮蒂宫' : 'Mercato Centrale',
            activities: [
              {
                id: 'a-flo-5',
                title: isZh ? '托斯卡纳牛排晚餐' : 'Trattoria Cammillo',
                category: 'food',
                time: '19:30',
                durationMinutes: 90,
                place: {name: 'Trattoria Cammillo', lat: 43.7689, lng: 11.2498},
                expenseId: 'exp-eu-trattoria',
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-flo-1',
            title: isZh ? '波波里花园' : 'Boboli Gardens',
            category: 'sight',
            place: {name: isZh ? '波波里花园' : 'Boboli Gardens', lat: 43.7629, lng: 11.2485},
          },
          {
            id: 'i-flo-2',
            title: isZh ? '圣米尼亚托大殿' : 'San Miniato al Monte',
            category: 'sight',
            place: {name: 'San Miniato al Monte', lat: 43.7634, lng: 11.265},
          },
        ],
      },
      {
        id: 's-rome',
        name: isZh ? '罗马，意大利' : 'Rome, Italy',
        lat: 41.9028,
        lng: 12.4964,
        countryCode: 'IT',
        countryName: isZh ? '意大利' : 'Italy',
        stay: {
          name: isZh ? '罗马章节酒店' : 'Chapter Roma',
          lat: 41.8942,
          lng: 12.4737,
          address: 'Via di Santa Maria de’ Calderari 47, Rome',
        },
        days: [
          {
            id: 'd-rom-1',
            title: isZh ? '特拉斯提弗列夜晚' : 'Trastevere Evening',
            activities: [
              {
                id: 'a-rom-1',
                title: isZh ? '特拉斯提弗列晚餐' : 'Trastevere Dinner',
                category: 'food',
                time: '20:00',
                durationMinutes: 90,
                place: {name: 'Trastevere', lat: 41.8895, lng: 12.4701},
              },
            ],
          },
          {
            id: 'd-rom-2',
            title: isZh ? '古罗马帝国遗迹' : 'Ancient Rome',
            activities: [
              {
                id: 'a-rom-2',
                title: isZh ? '罗马斗兽场与广场' : 'Colosseum & Roman Forum',
                category: 'sight',
                time: '09:00',
                durationMinutes: 180,
                place: {name: isZh ? '罗马斗兽场' : 'Colosseum', lat: 41.8902, lng: 12.4922},
              },
            ],
          },
          {
            id: 'd-rom-3',
            title: isZh ? '梵蒂冈艺术之日' : 'Vatican Day',
            activities: [
              {
                id: 'a-rom-3',
                title: isZh ? '梵蒂冈博物馆' : 'Vatican Museums',
                category: 'sight',
                time: '09:30',
                durationMinutes: 180,
                place: {name: isZh ? '梵蒂冈博物馆' : 'Vatican Museums', lat: 41.9065, lng: 12.4536},
              },
            ],
          },
          {
            id: 'd-rom-4',
            title: isZh ? '喷泉与万神殿' : 'Fountains & Pantheon',
            activities: [
              {
                id: 'a-rom-4',
                title: isZh ? '万神殿与许愿池' : 'Pantheon & Trevi Fountain',
                category: 'sight',
                time: '10:00',
                durationMinutes: 90,
                place: {name: isZh ? '万神殿' : 'Pantheon', lat: 41.8986, lng: 12.4769},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-rom-1',
            title: isZh ? '鲍格才别墅公园' : 'Villa Borghese',
            category: 'activity',
            place: {name: isZh ? '鲍格才别墅公园' : 'Villa Borghese', lat: 41.9142, lng: 12.4852},
          },
          {
            id: 'i-rom-2',
            title: isZh ? '鲜花广场集市' : 'Campo de’ Fiori',
            category: 'food',
            place: {name: 'Campo de’ Fiori', lat: 41.8956, lng: 12.4722},
          },
        ],
      },
    ],
    legs: [
      {
        id: 'leg-eu-1',
        fromStopId: 's-london',
        toStopId: 's-paris',
        mode: 'train',
        departureTime: '09:31',
        durationMinutes: 136,
        carrier: 'Eurostar 9014',
        notes: isZh ? '提前 45 分钟抵达圣潘克拉斯车站' : 'Arrive at St Pancras 45m early',
        documentId: 'doc-eu-eurostar',
        expenseId: 'exp-eu-eurostar',
      },
      {
        id: 'leg-eu-2',
        fromStopId: 's-paris',
        toStopId: 's-florence',
        mode: 'flight',
        departureTime: '10:15',
        durationMinutes: 105,
        carrier: 'Air France AF1066',
      },
      {
        id: 'leg-eu-3',
        fromStopId: 's-florence',
        toStopId: 's-rome',
        mode: 'train',
        departureTime: '10:14',
        durationMinutes: 96,
        carrier: 'Frecciarossa 9527',
      },
    ],
    notes: isZh
      ? '难忘的旅程！佛罗伦萨的牛排与罗马的披萨都很棒。'
      : 'Amazing trip! Best bistecchina in Florence and pizza in Rome.',
    links: [
      {
        id: 'link1',
        title: isZh ? '欧洲铁路通票' : 'Eurail Pass',
        url: 'https://www.eurail.com',
      },
    ],
    photos: [
      {
        id: 'p1',
        url: 'https://picsum.photos/seed/paris/800/600',
        caption: isZh ? '埃菲尔铁塔' : 'Eiffel Tower',
      },
    ],
    packingList: [],
    budget: {
      total: 5000,
      currency: DEFAULT_CURRENCY,
      travelers: 1,
      expenses: [
        {
          id: 'exp-eu-eurostar',
          amount: 165,
          category: 'Transport',
          description: isZh ? '欧洲之星车票' : 'Eurostar ticket',
          date: '2023-06-04',
        },
        {
          id: 'exp-eu-louvre',
          amount: 24,
          category: 'Activities',
          description: isZh ? '卢浮宫门票' : 'Louvre timed entry',
          date: '2023-06-05',
        },
        {
          id: 'exp-eu-trattoria',
          amount: 68,
          category: 'Food',
          description: isZh ? '佛罗伦萨晚餐' : 'Trattoria Cammillo dinner',
          date: '2023-06-10',
        },
      ],
    },
    documents: [
      {
        id: 'doc-eu-eurostar',
        type: 'Train',
        title: isZh ? '欧洲之星确认单' : 'Eurostar Confirmation',
        referenceNumber: 'ES-9014-UK',
        notes: isZh ? '6 号车厢 31 座' : 'Coach 6, Seat 31',
      },
      {
        id: 'doc-eu-louvre',
        type: 'Tour',
        title: isZh ? '卢浮宫定时门票' : 'Louvre Timed Ticket',
        referenceNumber: 'LVR-0605',
        notes: isZh ? '金字塔入口入场' : 'Pyramid entrance',
      },
    ],
  };
}

function buildJapanTrip(isZh: boolean): Trip {
  return {
    id: '2',
    name: isZh ? '日本漫游计划' : 'Japan Adventure',
    description: isZh
      ? '春季慢游东京、箱根、京都、大阪与金泽'
      : 'Spring rail journey across Tokyo, Hakone, Kyoto, Osaka & Kanazawa',
    status: 'planned',
    startDate: '2027-04-10',
    endDate: '2027-04-24',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-20T09:15:00.000Z',
    color: '#d95d39',
    stops: [
      {
        id: 's-tokyo',
        name: isZh ? '东京，日本' : 'Tokyo, Japan',
        lat: 35.6762,
        lng: 139.6503,
        countryCode: 'JP',
        countryName: isZh ? '日本' : 'Japan',
        stay: {
          name: isZh ? '新宿格兰贝尔酒店' : 'Shinjuku Granbell Hotel',
          lat: 35.6967,
          lng: 139.7044,
          address: '2-14-5 Kabukicho, Shinjuku-ku, Tokyo',
        },
        days: [
          {
            id: 'd-tok-1',
            title: isZh ? '抵达与新宿夜色' : 'Arrival & Shinjuku',
            activities: [
              {
                id: 'a-tok-1',
                title: isZh ? '东京都厅展望台' : 'Tokyo Metropolitan Observatory',
                category: 'sight',
                time: '16:30',
                durationMinutes: 60,
                place: {
                  name: isZh ? '东京都厅展望台' : 'Tokyo Metropolitan Government Bldg',
                  lat: 35.6896,
                  lng: 139.6917,
                },
              },
              {
                id: 'a-tok-2',
                title: isZh ? '思出横丁烤串晚餐' : 'Omoide Yokocho Dinner',
                category: 'food',
                time: '19:00',
                durationMinutes: 90,
                place: {name: isZh ? '思出横丁' : 'Omoide Yokocho', lat: 35.6929, lng: 139.6995},
              },
            ],
          },
          {
            id: 'd-tok-2',
            title: isZh ? '浅草与上野文化线' : 'Asakusa & Ueno',
            activities: [
              {
                id: 'a-tok-3',
                title: isZh ? '浅草寺晨访' : 'Senso-ji Temple',
                category: 'sight',
                time: '08:30',
                durationMinutes: 90,
                place: {name: isZh ? '浅草寺' : 'Senso-ji Temple', lat: 35.7148, lng: 139.7967},
              },
              {
                id: 'a-tok-4',
                title: isZh ? '上野公园赏樱' : 'Ueno Park Stroll',
                category: 'activity',
                time: '11:00',
                durationMinutes: 90,
                place: {name: isZh ? '上野公园' : 'Ueno Park', lat: 35.714, lng: 139.774},
              },
              {
                id: 'a-tok-5',
                title: isZh ? '银座寿司晚餐' : 'Ginza Sushi Dinner',
                category: 'food',
                time: '18:30',
                durationMinutes: 90,
                place: {name: isZh ? '银座' : 'Ginza', lat: 35.6717, lng: 139.765},
                expenseId: 'exp-jp-sushi',
              },
            ],
          },
          {
            id: 'd-tok-3',
            title: isZh ? '丰洲与涉谷潮流' : 'Toyosu & Shibuya',
            activities: [
              {
                id: 'a-tok-6',
                title: isZh ? 'teamLab Planets 光影展' : 'teamLab Planets',
                category: 'activity',
                time: '10:00',
                durationMinutes: 120,
                place: {name: 'teamLab Planets Toyosu', lat: 35.6491, lng: 139.7898},
                documentId: 'doc-jp-teamlab',
                expenseId: 'exp-jp-teamlab',
              },
              {
                id: 'a-tok-7',
                title: isZh ? '涉谷十字路口与 Sky' : 'Shibuya Crossing & Sky',
                category: 'sight',
                time: '17:00',
                durationMinutes: 90,
                place: {name: isZh ? '涉谷十字路口' : 'Shibuya Crossing', lat: 35.6595, lng: 139.7005},
              },
            ],
          },
          {
            id: 'd-tok-4',
            title: isZh ? '明治神宫与原宿' : 'Meiji Shrine & Harajuku',
            activities: [
              {
                id: 'a-tok-8',
                title: isZh ? '明治神宫' : 'Meiji Jingu Shrine',
                category: 'sight',
                time: '09:00',
                durationMinutes: 90,
                place: {name: isZh ? '明治神宫' : 'Meiji Jingu Shrine', lat: 35.6764, lng: 139.6993},
              },
              {
                id: 'a-tok-9',
                title: isZh ? '表参道精品咖啡' : 'Omotesando Coffee',
                category: 'food',
                time: '11:30',
                durationMinutes: 60,
                place: {name: isZh ? '表参道' : 'Omotesando', lat: 35.6652, lng: 139.7125},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-tok-1',
            title: isZh ? '谷中银座老街' : 'Yanaka Ginza',
            category: 'activity',
            place: {name: isZh ? '谷中银座' : 'Yanaka Ginza', lat: 35.7276, lng: 139.7658},
          },
          {
            id: 'i-tok-2',
            title: isZh ? '根津美术馆' : 'Nezu Museum',
            category: 'sight',
            place: {name: isZh ? '根津美术馆' : 'Nezu Museum', lat: 35.6623, lng: 139.718},
          },
          {
            id: 'i-tok-3',
            title: isZh ? '下北泽古着街' : 'Shimokitazawa',
            category: 'activity',
            place: {name: isZh ? '下北泽' : 'Shimokitazawa', lat: 35.6616, lng: 139.6682},
          },
        ],
      },
      {
        id: 's-hakone',
        name: isZh ? '箱根，日本' : 'Hakone, Japan',
        lat: 35.2324,
        lng: 139.1069,
        countryCode: 'JP',
        countryName: isZh ? '日本' : 'Japan',
        stay: {
          name: isZh ? '强罗花坛温泉旅馆' : 'Gora Kadan',
          lat: 35.2494,
          lng: 139.0488,
          address: '1300 Gora, Hakone-machi',
        },
        days: [
          {
            id: 'd-hak-1',
            title: isZh ? '登山缆车与温泉' : 'Ropeway & Onsen',
            activities: [
              {
                id: 'a-hak-1',
                title: isZh ? '雕刻之森美术馆' : 'Hakone Open-Air Museum',
                category: 'sight',
                time: '12:00',
                durationMinutes: 120,
                place: {name: isZh ? '雕刻之森美术馆' : 'Hakone Open-Air Museum', lat: 35.2448, lng: 139.0517},
              },
              {
                id: 'a-hak-2',
                title: isZh ? '大涌谷与芦之湖游船' : 'Owakudani & Lake Ashi',
                category: 'sight',
                time: '14:30',
                durationMinutes: 120,
                place: {name: isZh ? '大涌谷' : 'Owakudani', lat: 35.2435, lng: 139.0205},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-hak-1',
            title: isZh ? '箱根玻璃之森美术馆' : 'Hakone Venetian Glass Museum',
            category: 'sight',
            place: {name: isZh ? '玻璃之森美术馆' : 'Hakone Glass Museum', lat: 35.2667, lng: 139.0195},
          },
        ],
      },
      {
        id: 's-kyoto',
        name: isZh ? '京都，日本' : 'Kyoto, Japan',
        lat: 35.0116,
        lng: 135.7681,
        countryCode: 'JP',
        countryName: isZh ? '日本' : 'Japan',
        stay: {
          name: isZh ? '京都祇园塞莱斯廷酒店' : 'The Celestine Kyoto Gion',
          lat: 34.9999,
          lng: 135.7745,
          address: '572 Komatsucho, Higashiyama-ku, Kyoto',
        },
        days: [
          {
            id: 'd-kyo-1',
            title: isZh ? '抵达京都与祇园夜步' : 'Gion Evening Walk',
            activities: [
              {
                id: 'a-kyo-1',
                title: isZh ? '花见小路与白川' : 'Hanamikoji Street & Shirakawa',
                category: 'sight',
                time: '17:30',
                durationMinutes: 90,
                place: {name: isZh ? '花见小路' : 'Hanamikoji Street', lat: 35.0029, lng: 135.7751},
              },
            ],
          },
          {
            id: 'd-kyo-2',
            title: isZh ? '伏见稻荷与清水寺' : 'Fushimi Inari & Kiyomizu',
            activities: [
              {
                id: 'a-kyo-2',
                title: isZh ? '伏见稻荷大社千本鸟居' : 'Fushimi Inari Taisha',
                category: 'sight',
                time: '07:30',
                durationMinutes: 120,
                place: {name: isZh ? '伏见稻荷大社' : 'Fushimi Inari Taisha', lat: 34.9671, lng: 135.7727},
              },
              {
                id: 'a-kyo-3',
                title: isZh ? '清水寺与二年坂' : 'Kiyomizu-dera & Ninenzaka',
                category: 'sight',
                time: '13:30',
                durationMinutes: 120,
                place: {name: isZh ? '清水寺' : 'Kiyomizu-dera', lat: 34.9949, lng: 135.785},
              },
            ],
          },
          {
            id: 'd-kyo-3',
            title: isZh ? '岚山竹林与渡月桥' : 'Arashiyama Bamboo Grove',
            activities: [
              {
                id: 'a-kyo-4',
                title: isZh ? '岚山竹林小径' : 'Arashiyama Bamboo Grove',
                category: 'sight',
                time: '08:00',
                durationMinutes: 90,
                place: {name: isZh ? '岚山竹林' : 'Arashiyama Bamboo Grove', lat: 35.017, lng: 135.6713},
              },
              {
                id: 'a-kyo-5',
                title: isZh ? '天龙寺曹源池庭园' : 'Tenryu-ji Temple',
                category: 'sight',
                time: '10:00',
                durationMinutes: 75,
                place: {name: isZh ? '天龙寺' : 'Tenryu-ji Temple', lat: 35.0157, lng: 135.6738},
              },
            ],
          },
          {
            id: 'd-kyo-4',
            title: isZh ? '锦市场与茶道体验' : 'Nishiki Market & Tea',
            activities: [
              {
                id: 'a-kyo-6',
                title: isZh ? '锦市场小吃巡游' : 'Nishiki Market Tasting',
                category: 'food',
                time: '11:30',
                durationMinutes: 90,
                place: {name: isZh ? '锦市场' : 'Nishiki Market', lat: 35.005, lng: 135.7649},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-kyo-1',
            title: isZh ? '哲学之道' : 'Philosopher’s Path',
            category: 'activity',
            place: {name: isZh ? '哲学之道' : 'Philosopher’s Path', lat: 35.0268, lng: 135.7957},
          },
          {
            id: 'i-kyo-2',
            title: isZh ? '金阁寺' : 'Kinkaku-ji',
            category: 'sight',
            place: {name: isZh ? '金阁寺' : 'Kinkaku-ji', lat: 35.0394, lng: 135.7292},
          },
        ],
      },
      {
        id: 's-osaka',
        name: isZh ? '大阪，日本' : 'Osaka, Japan',
        lat: 34.6937,
        lng: 135.5023,
        countryCode: 'JP',
        countryName: isZh ? '日本' : 'Japan',
        stay: {
          name: isZh ? '大阪十字酒店' : 'Cross Hotel Osaka',
          lat: 34.6703,
          lng: 135.5008,
          address: '2-5-15 Shinsaibashisuji, Chuo-ku, Osaka',
        },
        days: [
          {
            id: 'd-osa-1',
            title: isZh ? '道顿堀美食夜' : 'Dotonbori Street Food',
            activities: [
              {
                id: 'a-osa-1',
                title: isZh ? '道顿堀章鱼烧与大阪烧' : 'Dotonbori Food Walk',
                category: 'food',
                time: '18:00',
                durationMinutes: 120,
                place: {name: isZh ? '道顿堀' : 'Dotonbori', lat: 34.6687, lng: 135.5013},
              },
            ],
          },
          {
            id: 'd-osa-2',
            title: isZh ? '大阪城公园' : 'Osaka Castle Park',
            activities: [
              {
                id: 'a-osa-2',
                title: isZh ? '大阪城天守阁' : 'Osaka Castle',
                category: 'sight',
                time: '09:30',
                durationMinutes: 120,
                place: {name: isZh ? '大阪城' : 'Osaka Castle', lat: 34.6873, lng: 135.5262},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-osa-1',
            title: isZh ? '新世界通天阁' : 'Shinsekai',
            category: 'sight',
            place: {name: isZh ? '新世界' : 'Shinsekai', lat: 34.6525, lng: 135.5063},
          },
          {
            id: 'i-osa-2',
            title: isZh ? '黑门市场' : 'Kuromon Market',
            category: 'food',
            place: {name: isZh ? '黑门市场' : 'Kuromon Market', lat: 34.6656, lng: 135.5067},
          },
        ],
      },
      {
        id: 's-kanazawa',
        name: isZh ? '金泽，日本' : 'Kanazawa, Japan',
        lat: 36.5613,
        lng: 136.6562,
        countryCode: 'JP',
        countryName: isZh ? '日本' : 'Japan',
        stay: {
          name: isZh ? '金泽 KUMU 酒店' : 'KUMU Kanazawa',
          lat: 36.5681,
          lng: 136.6552,
          address: '2-40 Kamitsutsumicho, Kanazawa',
        },
        days: [
          {
            id: 'd-kan-1',
            title: isZh ? '东茶屋街黄昏' : 'Higashi Chaya Evening',
            activities: [
              {
                id: 'a-kan-1',
                title: isZh ? '东茶屋街漫步' : 'Higashi Chaya District',
                category: 'sight',
                time: '16:00',
                durationMinutes: 90,
                place: {name: isZh ? '东茶屋街' : 'Higashi Chaya District', lat: 36.5726, lng: 136.6669},
              },
            ],
          },
          {
            id: 'd-kan-2',
            title: isZh ? '兼六园与近江町市场' : 'Kenroku-en & Omicho Market',
            activities: [
              {
                id: 'a-kan-2',
                title: isZh ? '兼六园庭园' : 'Kenroku-en Garden',
                category: 'sight',
                time: '09:00',
                durationMinutes: 120,
                place: {name: isZh ? '兼六园' : 'Kenroku-en Garden', lat: 36.5621, lng: 136.6627},
              },
              {
                id: 'a-kan-3',
                title: isZh ? '近江町市场海鲜丼' : 'Omicho Market Seafood Bowl',
                category: 'food',
                time: '12:30',
                durationMinutes: 75,
                place: {name: isZh ? '近江町市场' : 'Omicho Market', lat: 36.5718, lng: 136.6562},
              },
            ],
          },
          {
            id: 'd-kan-3',
            title: isZh ? '武家屋敷与金泽城' : 'Samurai District & Castle',
            activities: [
              {
                id: 'a-kan-4',
                title: isZh ? '长町武家屋敷迹' : 'Nagamachi Samurai District',
                category: 'sight',
                time: '10:00',
                durationMinutes: 90,
                place: {name: isZh ? '长町武家屋敷迹' : 'Nagamachi Samurai District', lat: 36.5641, lng: 136.6503},
              },
            ],
          },
          {
            id: 'd-kan-4',
            title: isZh ? '铃木大拙馆与返程' : 'D.T. Suzuki Museum & Departure',
            activities: [
              {
                id: 'a-kan-5',
                title: isZh ? '铃木大拙馆静思' : 'D.T. Suzuki Museum',
                category: 'activity',
                time: '09:30',
                durationMinutes: 60,
                place: {name: isZh ? '铃木大拙馆' : 'D.T. Suzuki Museum', lat: 36.5582, lng: 136.6625},
              },
            ],
          },
        ],
        ideas: [
          {
            id: 'i-kan-1',
            title: isZh ? '金泽 21 世纪美术馆' : '21st Century Museum of Contemporary Art',
            category: 'sight',
            place: {name: isZh ? '21 世纪美术馆' : '21st Century Museum', lat: 36.5609, lng: 136.6582},
          },
        ],
      },
    ],
    legs: [
      {
        id: 'leg-jp-1',
        fromStopId: 's-tokyo',
        toStopId: 's-hakone',
        mode: 'train',
        departureTime: '09:00',
        durationMinutes: 85,
        carrier: isZh ? '小田急浪漫特快' : 'Odakyu Romancecar',
      },
      {
        id: 'leg-jp-2',
        fromStopId: 's-hakone',
        toStopId: 's-kyoto',
        mode: 'train',
        departureTime: '10:30',
        durationMinutes: 140,
        carrier: isZh ? '新干线光号' : 'Shinkansen Hikari',
        notes: isZh ? '从小田原站换乘新干线' : 'Transfer at Odawara Station',
        documentId: 'doc-jp-jrpass',
        expenseId: 'exp-jp-rail',
      },
      {
        id: 'leg-jp-3',
        fromStopId: 's-kyoto',
        toStopId: 's-osaka',
        mode: 'train',
        departureTime: '10:00',
        durationMinutes: 30,
        carrier: isZh ? 'JR 新快速' : 'JR Special Rapid',
      },
      {
        id: 'leg-jp-4',
        fromStopId: 's-osaka',
        toStopId: 's-kanazawa',
        mode: 'train',
        departureTime: '09:30',
        durationMinutes: 145,
        carrier: isZh ? '雷鸟号 + 北陆新干线' : 'Thunderbird + Hokuriku Shinkansen',
      },
    ],
    notes: isZh
      ? '记得提前兑换 JR 通票并预订 teamLab 门票。'
      : 'Remember to exchange the JR Pass and reserve timed entry for teamLab.',
    links: [],
    photos: [],
    packingList: [],
    budget: {
      total: 4000,
      currency: DEFAULT_CURRENCY,
      travelers: 1,
      expenses: [
        {
          id: 'exp-jp-rail',
          amount: 340,
          category: 'Transport',
          description: isZh ? 'JR 全日本铁路通票' : 'JR Rail Pass (7-day)',
          date: '2027-04-15',
        },
        {
          id: 'exp-jp-teamlab',
          amount: 52,
          category: 'Activities',
          description: isZh ? 'teamLab Planets 门票' : 'teamLab Planets tickets',
          date: '2027-04-12',
        },
        {
          id: 'exp-jp-sushi',
          amount: 95,
          category: 'Food',
          description: isZh ? '银座板前寿司' : 'Ginza omakase dinner',
          date: '2027-04-11',
        },
      ],
    },
    documents: [
      {
        id: 'doc-jp-jrpass',
        type: 'Train',
        title: isZh ? 'JR 全日本铁路通票' : 'JR Rail Pass',
        referenceNumber: 'JRP-2027-8841',
        notes: isZh ? '在东京站八重洲北口兑换' : 'Exchange at Tokyo Station Yaesu North',
      },
      {
        id: 'doc-jp-teamlab',
        type: 'Tour',
        title: isZh ? 'teamLab Planets 门票预订' : 'teamLab Planets Booking',
        referenceNumber: 'TLP-0412-1000',
        notes: isZh ? '上午 10:00 场次，赤脚体验' : '10:00 AM slot, bare feet inside',
      },
    ],
  };
}

export function createDefaultTrips(locale: AppLocale = 'en'): Trip[] {
  const isZh = locale === 'zh-CN';
  return [buildEuroTrip(isZh), buildJapanTrip(isZh)];
}

export function createDefaultBucketLists(
  locale: AppLocale = 'en',
): BucketList[] {
  if (locale === 'zh-CN') {
    return [
      {
        id: 'bl1',
        name: '心愿目的地',
        color: '#d97706',
        items: [
          {
            id: 'b1',
            name: '马丘比丘，秘鲁',
            lat: -13.1631,
            lng: -72.545,
            addedAt: new Date(),
            visited: false,
          },
          {
            id: 'b2',
            name: '圣托里尼，希腊',
            lat: 36.3932,
            lng: 25.4615,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
      {
        id: 'bl2',
        name: '周末短途游',
        color: '#0d9488',
        items: [
          {
            id: 'b3',
            name: '太浩湖，加州',
            lat: 39.0968,
            lng: -120.0324,
            addedAt: new Date(),
            visited: false,
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'bl1',
      name: 'Dream Destinations',
      color: '#d97706',
      items: [
        {
          id: 'b1',
          name: 'Machu Picchu, Peru',
          lat: -13.1631,
          lng: -72.545,
          addedAt: new Date(),
          visited: false,
        },
        {
          id: 'b2',
          name: 'Santorini, Greece',
          lat: 36.3932,
          lng: 25.4615,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
    {
      id: 'bl2',
      name: 'Weekend Getaways',
      color: '#0d9488',
      items: [
        {
          id: 'b3',
          name: 'Lake Tahoe, CA',
          lat: 39.0968,
          lng: -120.0324,
          addedAt: new Date(),
          visited: false,
        },
      ],
    },
  ];
}
